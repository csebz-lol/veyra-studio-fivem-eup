using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml.Linq;

// Only clothing and its metadata go into the shared resource. Never import scripts.
internal static class Eup {
 static readonly StringComparer CI=StringComparer.OrdinalIgnoreCase;
 static readonly Regex Asset=new(@"^[a-z0-9_][a-z0-9_^@.+-]*\.(ymt|ydd|ytd|meta)$",RegexOptions.IgnoreCase);
 public static string Home(string root){
  if(!Directory.Exists(root))throw new IOException("Choose your resources folder first.");
  var home=Path.Combine(root,"eup-stream");
  if(!File.Exists(Path.Combine(home,"fxmanifest.lua"))||!Directory.Exists(Path.Combine(home,"stream")))
   throw new IOException("Choose the resources folder containing eup-stream/stream and eup-stream/fxmanifest.lua.");
  return home;
 }
 public static Dictionary<string,byte[]> ReadPack(string file){
  var files=new Dictionary<string,byte[]>(CI);
  long total=0;
  void Read(string name,long length,Func<Stream> open){
   if(!Asset.IsMatch(name))return;
   if(length<=0||length>134217728||(total+=length)>536870912)throw new IOException("Invalid or oversized asset: "+name);
   using var input=open();
   byte[] content=new byte[(int)length];input.ReadExactly(content);
   if(!files.TryAdd(name,content))throw new IOException("Duplicate asset: "+name);
  }
  if(Directory.Exists(file)){
   foreach(var f in new DirectoryInfo(file).EnumerateFiles("*",new EnumerationOptions{RecurseSubdirectories=true,AttributesToSkip=FileAttributes.ReparsePoint,IgnoreInaccessible=false}))
    Read(f.Name,f.Length,f.OpenRead);
  }else{
   using var zip=ZipFile.OpenRead(file);
   foreach(var e in zip.Entries)Read(e.Name,e.Length,e.Open);
  }
  return files;
 }
 public static Dictionary<string,byte[]> Plan(string home,string name,Dictionary<string,byte[]> files,bool importing=false){
  if(!Regex.IsMatch(name,"^[a-z0-9_]{1,48}$"))throw new IOException("Choose a shorter clothing name.");
  var target="stream/veyra_"+name+"/";
  var assets=new Dictionary<string,byte[]>(CI);
  foreach(var pair in files){
   var n=Path.GetFileName(pair.Key);
   if(!Asset.IsMatch(n))continue;
   if(Regex.IsMatch(n,@"^(CON|AUX|PRN|NUL|COM[1-9]|LPT[1-9])\.",RegexOptions.IgnoreCase)||!assets.TryAdd(n,pair.Value))throw new IOException("Invalid or duplicate file: "+n);
  }
  if(!assets.Keys.Any(x=>x.EndsWith(".ytd",StringComparison.OrdinalIgnoreCase)))throw new IOException("No clothing texture (.ytd) found.");
  var output=new Dictionary<string,byte[]>(CI);
  byte[] original=File.ReadAllBytes(Path.Combine(home,"fxmanifest.lua"));
  string manifest=new UTF8Encoding(false,true).GetString(original);
  var metaNames=new HashSet<string>(CI);
  foreach(var (n,bytes) in assets.Where(p=>CI.Equals(Path.GetExtension(p.Key),".meta"))){
   using var reader=System.Xml.XmlReader.Create(new MemoryStream(bytes),new System.Xml.XmlReaderSettings{DtdProcessing=System.Xml.DtdProcessing.Prohibit,XmlResolver=null});
   var meta=XElement.Load(reader);
   var full=(string?)meta.Element("fullDlcName");
   if(meta.Name.LocalName!="ShopPedApparel"||string.IsNullOrEmpty(full)||!metaNames.Add(full)||!assets.ContainsKey(full+".ymt")||
     !assets.Keys.Any(k=>k.StartsWith(full+"^",StringComparison.OrdinalIgnoreCase)&&CI.Equals(Path.GetExtension(k),".ydd"))||
     !assets.Keys.Any(k=>k.StartsWith(full+"^",StringComparison.OrdinalIgnoreCase)&&CI.Equals(Path.GetExtension(k),".ytd")))
    throw new IOException("Incomplete add-on. Check the META, YMT, YDD and YTD for "+n);
   string path="data/"+n;
   var lines=manifest.Split('\n').Where(x=>!x.TrimStart().StartsWith("--")).ToArray();
   if(!lines.Any(x=>x.Contains("SHOP_PED_APPAREL_META_FILE")&&(x.Contains(path,StringComparison.OrdinalIgnoreCase)||x.Contains("data/*.meta")||x.Contains("data/**/*.meta"))))
    manifest+="\r\nfiles { '"+path+"' }\r\ndata_file 'SHOP_PED_APPAREL_META_FILE' '"+path+"'\r\n";
  }
  foreach(string n in assets.Keys.Where(x=>CI.Equals(Path.GetExtension(x),".ymt")))
   if(!metaNames.Contains(Path.GetFileNameWithoutExtension(n)))throw new IOException("Missing ShopPedApparel META for "+n);
  var existing=Directory.EnumerateFiles(home,"*",new EnumerationOptions{RecurseSubdirectories=true,IgnoreInaccessible=false,AttributesToSkip=FileAttributes.ReparsePoint})
     .Where(x=>assets.ContainsKey(Path.GetFileName(x))).ToLookup(x=>Path.GetFileName(x),CI);
  foreach(var (n,b) in assets){
   var path=CI.Equals(Path.GetExtension(n),".meta")?"data/"+n:target+n;
   foreach(var old in existing[n]){
    var rel=Path.GetRelativePath(home,old).Replace('\\','/');
    if(CI.Equals(path,rel)){
     if(importing&&!File.ReadAllBytes(old).SequenceEqual(b))throw new IOException("Conflicting file: "+rel);
    }else if(!CI.Equals(Path.GetExtension(n),".meta")&&File.ReadAllBytes(old).SequenceEqual(b))path=rel;
    else throw new IOException("Already used by eup-stream: "+rel+". Choose another name or texture.");
   }
   output[path]=b;
  }
  if(!Encoding.UTF8.GetBytes(manifest).SequenceEqual(original))output["fxmanifest.lua"]=Encoding.UTF8.GetBytes(manifest);
  else if(metaNames.Count>0)output["fxmanifest.lua"]=original;
  return output;
 }
 public static void Install(string home,Dictionary<string,byte[]> files,string backupRoot){
  var backup=Path.Combine(backupRoot,"EUP backups",DateTime.Now.ToString("yyyyMMdd-HHmmss")+"-"+Guid.NewGuid().ToString("N")[..6]);
  var changed=new List<(string file,string? copy)>();
  try{
   foreach(var (path,b) in files.OrderBy(p=>p.Key=="fxmanifest.lua")){
    var dest=Path.GetFullPath(Path.Combine(home,path));
    if(!dest.StartsWith(Path.GetFullPath(home)+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new IOException("Bad output path.");
    for(var dir=new DirectoryInfo(Path.GetDirectoryName(dest)!);dir!=null;dir=dir.Parent){
     if(dir.Exists&&dir.Attributes.HasFlag(FileAttributes.ReparsePoint))throw new IOException("Cannot install through a directory link.");
     if(CI.Equals(dir.FullName,home))break;
    }
    string? copy=null;
    if(File.Exists(dest)){
     if(File.GetAttributes(dest).HasFlag(FileAttributes.ReparsePoint))throw new IOException("Cannot replace a linked file.");
     if(File.ReadAllBytes(dest).SequenceEqual(b))continue;
     copy=Path.Combine(backup,path);Directory.CreateDirectory(Path.GetDirectoryName(copy)!);File.Copy(dest,copy);
    }
    Directory.CreateDirectory(Path.GetDirectoryName(dest)!);
    var tmp=dest+"."+Guid.NewGuid().ToString("N")+".tmp";
    try{File.WriteAllBytes(tmp,b);File.Move(tmp,dest,copy!=null);changed.Add((dest,copy));}
    finally{if(File.Exists(tmp))File.Delete(tmp);}
   }
  }catch{
   foreach(var (dest,copy) in changed.AsEnumerable().Reverse()){
    if(copy==null)File.Delete(dest);else File.Copy(copy,dest,true);
   }
   throw;
  }
 }
 public static void WriteZip(string path,Dictionary<string,byte[]> files){
  string tmp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
  try{
   using(var z=ZipFile.Open(tmp,ZipArchiveMode.Create)){
    foreach(var (rel,b) in files){using var stream=z.CreateEntry("resources/eup-stream/"+rel).Open();stream.Write(b);}
   }
   File.Move(tmp,path,true);
  }finally{if(File.Exists(tmp))File.Delete(tmp);}
 }
}
