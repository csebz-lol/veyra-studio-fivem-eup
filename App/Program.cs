using CodeWalker.GameFiles;
using CodeWalker.Utils;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Globalization;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;
using System.IO.Compression;
using System.Diagnostics;
using System.Security.Cryptography;

static class Program {
 [STAThread] static void Main(string[] args) {
  CultureInfo.DefaultThreadCurrentCulture=CultureInfo.InvariantCulture;
  ApplicationConfiguration.Initialize();
  Application.Run(new Studio(args.Contains("--test")));
 }
}
record Item(string path,string name,string gender,string kind,string source,string[] files,string key);
class Studio : Form {
 readonly WebView2 web=new(){Dock=DockStyle.Fill};
 readonly string data=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Veyra EUP Studio");
 readonly string desktop=Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
 readonly bool test;
 readonly List<Item> library=new();

 readonly SemaphoreSlim gate=new(1);
 string LogFile=>Path.Combine(data,"test.log");


 [DllImport("user32.dll")] static extern bool ReleaseCapture();
 [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr hwnd,int message,IntPtr wp,IntPtr lp);
 void BoundsForMonitor(){
  var screen=Screen.FromHandle(Handle);
  var area=screen.WorkingArea;area.Offset(-screen.Bounds.Left,-screen.Bounds.Top);
  if(MaximizedBounds!=area)MaximizedBounds=area;
 }
 void ToggleMax(){
  if(WindowState==FormWindowState.Maximized)WindowState=FormWindowState.Normal;
  else{BoundsForMonitor();WindowState=FormWindowState.Maximized;}
 }
 void StartDrag(){
  if((MouseButtons&MouseButtons.Left)==0)return;
  var point=Cursor.Position;
  if(WindowState==FormWindowState.Maximized){
   var ratio=(point.X-Left)/(double)Width;WindowState=FormWindowState.Normal;
   Location=new Point(point.X-(int)(ratio*Width),point.Y-21);
  }
  ReleaseCapture();SendMessage(Handle,0xA1,2,0);
 }
 protected override void WndProc(ref Message m){
  if(m.Msg==0x84&&WindowState==FormWindowState.Normal){
   var p=PointToClient(Cursor.Position);int x=p.X<6?-1:p.X>=Width-6?1:0,y=p.Y<6?-1:p.Y>=Height-6?1:0;
   if(x!=0||y!=0){m.Result=y<0?(x<0?13:x>0?14:12):y>0?(x<0?16:x>0?17:15):x<0?10:11;return;}
  }
  base.WndProc(ref m);
 }
 public Studio(bool testing){
  test=testing;Text="Veyra   /   EUP Studio";Size=new Size(Math.Min(1580,Screen.PrimaryScreen!.WorkingArea.Width),Math.Min(966,Screen.PrimaryScreen.WorkingArea.Height));MinimumSize=new Size(960,640);StartPosition=FormStartPosition.CenterScreen;
  Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
  Directory.CreateDirectory(data);

  FormBorderStyle=FormBorderStyle.None;BackColor=Color.FromArgb(15,17,21);
  web.DefaultBackgroundColor=BackColor;
  Padding=new Padding(5);
  Resize+=(_,_)=>{
   Padding=new Padding(WindowState==FormWindowState.Maximized?0:5);
   if(web.CoreWebView2!=null&&WindowState!=FormWindowState.Minimized)
    web.CoreWebView2.ExecuteScriptAsync("window.showMax?.("+(WindowState==FormWindowState.Maximized?"true":"false")+")");
  };
  if(!test){Load+=(_,_)=>{BoundsForMonitor();WindowState=FormWindowState.Maximized;};}
  if(test)File.WriteAllText(LogFile,"starting\n");
  Controls.Add(web);
  FormClosing+=async (_,args)=>{
   if(closing||test||web.CoreWebView2==null||args.CloseReason!=CloseReason.UserClosing)return;
   args.Cancel=true;
   try{
    var status=await web.CoreWebView2.ExecuteScriptAsync("window.saveBeforeExit?.()");
    if(status=="true"){
     for(int i=0;i<80;i++){
      await Task.Delay(60);
      if(await web.CoreWebView2.ExecuteScriptAsync("window.savedBeforeExit")=="true")break;
     }
     if(await web.CoreWebView2.ExecuteScriptAsync("window.savedBeforeExit")!="true"&&MessageBox.Show("The draft has not finished saving. Close anyway?","Veyra",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
    }
   }catch{}
   closing=true;BeginInvoke(Close);
  };
  Shown+=async (_,_)=>{
   try{
    var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(data,"WebView2Studio"));
    await web.EnsureCoreWebView2Async(env);
    var c=web.CoreWebView2;
    c.SetVirtualHostNameToFolderMapping("veyra.local",Path.Combine(AppContext.BaseDirectory,"ui"),CoreWebView2HostResourceAccessKind.DenyCors);
    c.Settings.AreDefaultContextMenusEnabled=false;c.Settings.IsZoomControlEnabled=false;
    c.NavigationStarting+=(_,e)=>e.Cancel=!e.Uri.StartsWith("https://veyra.local/index.html");
    c.NewWindowRequested+=(_,e)=>e.Handled=true;
    c.WebMessageReceived+=Message;
    web.Source=new Uri("https://veyra.local/index.html"+(test?"?test":""));
   }catch(Exception e){MessageBox.Show(e.Message,"Veyra");Close();}
  };
 }
 static string Hash(string s)=>Convert.ToHexString(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(s)))[..20];
 readonly Dictionary<string,RpfResourceFileEntry> gameFiles=new(StringComparer.OrdinalIgnoreCase);
 readonly Queue<string> packs=new();
 readonly HashSet<string> indexed=new(StringComparer.OrdinalIgnoreCase);
 string gta="";
 bool initialized;
 bool closing;
 static readonly Regex garment=new(@"^(?<kind>p_head|p_eyes|p_ears|p_lwrist|p_rwrist|jbib|lowr|hand|berd|teef|task|feet|accs|uppr|decl|hair|head|p_ear|p_misc)_(?<num>\d{3,4})(?:_[a-z])?$",RegexOptions.IgnoreCase);
 readonly Dictionary<string,RpfFileEntry> records=new(StringComparer.OrdinalIgnoreCase);
 void InitGame(){
  if(initialized)return;
  var ini=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"FiveM","FiveM.app","CitizenFX.ini");
  var custom=Path.Combine(data,"game.txt");
  gta=new[]{File.Exists(custom)?File.ReadAllText(custom):"",File.Exists(ini)?File.ReadLines(ini).FirstOrDefault(s=>s.StartsWith("IVPath="))?[7..]:"",@"D:\Grand Theft Auto V Legacy",@"C:\Program Files\Rockstar Games\Grand Theft Auto V",@"C:\Program Files (x86)\Steam\steamapps\common\Grand Theft Auto V"}.FirstOrDefault(s=>!string.IsNullOrEmpty(s)&&File.Exists(Path.Combine(s,"x64v.rpf"))&&File.Exists(Path.Combine(s,"GTA5.exe")))??throw new Exception("Choose your GTA V Legacy folder.");
  GTA5Keys.LoadFromPath(gta);
  ScanArchive("x64v.rpf");
  if(library.Count==0)throw new Exception("No clothing found. Choose the GTA V Legacy folder containing GTA5.exe.");
  var dlc=Path.Combine(gta,"update","x64","dlcpacks");
  if(Directory.Exists(dlc))foreach(var d in Directory.EnumerateDirectories(dlc).Where(p=>!Path.GetFileName(p).Contains("g9ec")&&(Path.GetFileName(p).StartsWith("mp")||Path.GetFileName(p).StartsWith("patch20"))).OrderBy(d=>d)){
   var path=Path.Combine(d,"dlc.rpf");
   if(File.Exists(path))packs.Enqueue(Path.GetRelativePath(gta,path));
  }
  initialized=true;
 }
 void ScanArchive(string name){
  var r=new RpfFile(Path.Combine(gta,name),name);r.ScanStructure(_=>{},_=>{});
  if(r.AllEntries==null)throw new Exception("Cannot read "+name);
  var source=name=="x64v.rpf"?"Base game":name.Split('\\')[3];
  void Collect(RpfFile f){
   if(f.AllEntries==null)return;
   foreach(var e in f.AllEntries.OfType<RpfFileEntry>())if(e.NameLower.EndsWith(".ymt")&&e.NameLower.Contains("_freemode_01"))records.TryAdd(Path.GetFileNameWithoutExtension(e.NameLower),e);
   var files=f.AllEntries.OfType<RpfResourceFileEntry>().Where(x=>x.Path.Contains("freemode_01",StringComparison.OrdinalIgnoreCase)&&(x.NameLower.EndsWith(".ydd")||x.NameLower.EndsWith(".ytd")));
   foreach(var group in files.GroupBy(x=>Path.GetDirectoryName(x.Path)!)){
    string ped=Path.GetFileName(group.Key).ToLowerInvariant();
    if(!(ped.StartsWith("mp_m_freemode_01")||ped.StartsWith("mp_f_freemode_01")))continue;
    var tex=group.Where(x=>x.NameLower.EndsWith(".ytd")).OrderBy(x=>x.NameLower).ToArray();
    foreach(var e in group.Where(x=>x.NameLower.EndsWith(".ydd")).OrderBy(x=>x.NameLower)){
     string shortName=Path.GetFileNameWithoutExtension(e.NameLower);
     var match=garment.Match(shortName);if(!match.Success)continue;
     string k=match.Groups["kind"].Value,prefix=k+"_diff_"+match.Groups["num"].Value+"_";
     var ts=tex.Where(x=>x.NameLower.StartsWith(prefix)).ToArray();
     var title=ped+"^"+shortName;
     if(ts.Length==0||!indexed.Add(title))continue;
     gameFiles[e.Path]=e;foreach(var t in ts)gameFiles[t.Path]=t;
     library.Add(new(e.Path,title,ped.StartsWith("mp_f")?"Female":"Male",k,source,ts.Select(x=>x.Path).ToArray(),Hash(e.Path)));
    }
   }
   if(f.Children!=null)foreach(var child in f.Children)Collect(child);
  }
  Collect(r);
  if(name=="x64v.rpf")library.Sort((a,b)=>string.CompareOrdinal((a.kind=="jbib"?"0":"1")+(a.gender=="Male"?"0":"1")+a.name,(b.kind=="jbib"?"0":"1")+(b.gender=="Male"?"0":"1")+b.name));
 }
 YtdFile ReadTex(string file){
  var y=RpfFile.GetFile<YtdFile>(gameFiles[file]);
  var t=y.TextureDict.Textures.data_items.First();
  if(t.Width<1||t.Height<1||t.Width>8192||t.Height>8192)throw new Exception("Unsupported texture size.");
  return y;
 }
 readonly Dictionary<string,bool> palettes=new();
 // Palette shaders read the texture's alpha as a colour index, not as transparency.
 bool UsesPalette(string model){
  if(palettes.TryGetValue(model,out var known))return known;
  var shaders=RpfFile.GetFile<YddFile>(gameFiles[model]).Drawables.SelectMany(d=>d.ShaderGroup?.Shaders?.data_items??[]).ToArray();
  return palettes[model]=shaders.Length>0&&shaders.All(s=>s.ParametersList?.Hashes?.Any(h=>h.ToString().Equals("texturesamplerdiffpal",StringComparison.OrdinalIgnoreCase))==true);
 }
 string Picture(string model,string path,int thumb=0){
  var t=ReadTex(path).TextureDict.Textures.data_items[0];
  var pixels=DDSIO.GetPixels(t,0);
  // Solid pixels keep the colours shown in the editor. Otherwise the game recolours them per texture slot.
  if(UsesPalette(model))for(int i=3;i<pixels.Length;i+=4)if(pixels[i]>=32)pixels[i]=255;
  using var bmp=new Bitmap(t.Width,t.Height,PixelFormat.Format32bppArgb);
  var b=bmp.LockBits(new Rectangle(0,0,t.Width,t.Height),ImageLockMode.WriteOnly,bmp.PixelFormat);
  try{Marshal.Copy(pixels,0,b.Scan0,t.Width*t.Height*4);}finally{bmp.UnlockBits(b);}
  using var ms=new MemoryStream();
  if(thumb>0){using var small=new Bitmap(bmp,thumb,thumb);small.Save(ms,ImageFormat.Png);}else bmp.Save(ms,ImageFormat.Png);
  return "data:image/png;base64,"+Convert.ToBase64String(ms.ToArray());
 }
 byte[] Encode(string path,byte[] png,string? rename=null){
  var y=ReadTex(path);var t=y.TextureDict.Textures.data_items[0];
  using var source=new MemoryStream(png);using var img=new Bitmap(source);
  // The editor exports a whole multiple of the source size, so UVs stay aligned.
  int factor=img.Width/t.Width;
  if(factor<1||img.Width!=t.Width*factor||img.Height!=t.Height*factor||img.Width>4096||img.Height>4096)throw new Exception("Export requires a multiple of the original size, up to 4096 px.");
  bool compress=img.Width%4==0&&img.Height%4==0;
  using var raw=new MemoryStream();
  int w=img.Width,h=img.Height,levels=0;var top=Array.Empty<byte>();
  do{
   using var mip=new Bitmap(w,h,PixelFormat.Format32bppArgb);
   using(var g=Graphics.FromImage(mip)){
    g.CompositingMode=System.Drawing.Drawing2D.CompositingMode.SourceCopy;
    g.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
    using var attrs=new ImageAttributes();attrs.SetWrapMode(System.Drawing.Drawing2D.WrapMode.TileFlipXY);
    g.DrawImage(img,new Rectangle(0,0,w,h),0,0,img.Width,img.Height,GraphicsUnit.Pixel,attrs);
   }
   var bits=mip.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,mip.PixelFormat);
   var block=new byte[w*h*4];Marshal.Copy(bits.Scan0,block,0,block.Length);mip.UnlockBits(bits);
   if(levels==0)top=block;
   raw.Write(compress?Dxt5.Encode(block,w,h):block);
   levels++;w/=2;h/=2;
  }while(w>=4&&h>=4&&(!compress||w%4==0&&h%4==0));
  if(rename!=null){
   t.Name=rename;t.NameHash=JenkHash.GenHash(rename.ToLowerInvariant());
   y.TextureDict.BuildFromTextureList([t]);
  }
  t.Width=(ushort)img.Width;t.Height=(ushort)img.Height;
  t.Format=compress?TextureFormat.D3DFMT_DXT5:TextureFormat.D3DFMT_A8R8G8B8;t.Stride=(ushort)(compress?t.Width:t.Width*4);t.Levels=(byte)levels;t.Data.FullData=raw.ToArray();
  var bytes=y.Save();var check=new YtdFile();check.Load(bytes);
  var read=check.TextureDict.Textures.data_items[0];
  var pixels=DDSIO.GetPixels(read,0);
  if(read.Name!=t.Name||read.Width!=img.Width||read.Height!=img.Height||pixels.Length!=top.Length)throw new Exception("Texture verification failed.");
  double error=0;for(int i=0;i<top.Length;i++){double d=pixels[i]-top[i];error+=d*d;}
  if(test)File.AppendAllText(LogFile,$"TEXTURE {read.Width}x{read.Height} {read.Format} mips {read.Levels} rms {Math.Sqrt(error/top.Length):0.00} bytes {bytes.Length}\n");
  if(Math.Sqrt(error/top.Length)>(compress?6:0))throw new Exception("Texture verification failed.");
  return bytes;
 }
 byte[] Model(string path){
  var e=gameFiles[path];
  var raw=e.File.ExtractFile(e)??throw new Exception("Cannot read the clothing model.");
  var bytes=ResourceBuilder.AddResourceHeader(e,ResourceBuilder.Compress(raw));
  var check=new YddFile();check.Load(bytes);
  var original=RpfFile.GetFile<YddFile>(e);
  int Count(YddFile y)=>y.Drawables.Sum(d=>d.DrawableModels.High.Sum(m=>m.Geometries.Sum(g=>(int)g.VertexData.VertexCount)));
  if(Count(check)==0||Count(check)!=Count(original))throw new Exception("Model verification failed.");
  return bytes;
 }
 object Mesh(string path){
  var y=RpfFile.GetFile<YddFile>(gameFiles[path]);
  var parts=new List<object>();
  foreach(var d in y.Drawables.Take(1))foreach(var model in d.DrawableModels.High)foreach(var g in model.Geometries){
   var v=g.VertexData;
   var pos=new List<float>();var uv=new List<float>();
   for(int i=0;i<v.VertexCount;i++){
    var a=v.GetVector3(i,0);var u=v.GetVector2(i,6);
    pos.AddRange([a.X,a.Z,-a.Y]);uv.AddRange([u.X,u.Y]);
   }
   parts.Add(new{pos,uv,idx=g.IndexBuffer.Indices});
  }
  return parts;
 }
 static readonly Regex resourceName=new(@"^[a-z][a-z0-9_]{2,23}$");
 string ServerFile=>Path.Combine(data,"server.txt");
 string Server(){var s=File.Exists(ServerFile)?File.ReadAllText(ServerFile):"";return Directory.Exists(s)?s:"";}
 // Find streamed files that already use this item, so an export does not clash with them.
 object ServerCheck(Item it){
  var root=Server();if(root=="")return new{root,used=Array.Empty<object>(),model=""};
  string ped=it.name.Split('^')[0],number=garment.Match(it.name.Split('^')[1]).Groups["num"].Value;
  var pattern=new Regex("^"+Regex.Escape(ped+"^"+it.kind+"_diff_"+number+"_")+"([a-z])(_[a-z]+)?$",RegexOptions.IgnoreCase);
  var used=new Dictionary<string,string>();string model="";
  string Where(string file){
   var parts=Path.GetRelativePath(root,file).Split(Path.DirectorySeparatorChar)[..^1].Where(p=>p!="stream").ToArray();
   return parts.Length==0?"resources":string.Join(" / ",parts.TakeLast(2));
  }
  foreach(var file in Directory.EnumerateFiles(root,ped+"^"+it.kind+"_*",new EnumerationOptions{RecurseSubdirectories=true,IgnoreInaccessible=true})){
   var name=Path.GetFileNameWithoutExtension(file);
   if(file.EndsWith(".ydd",StringComparison.OrdinalIgnoreCase)){if(name.Equals(it.name,StringComparison.OrdinalIgnoreCase)&&model=="")model=Where(file);continue;}
   var match=pattern.Match(name);
   if(match.Success&&file.EndsWith(".ytd",StringComparison.OrdinalIgnoreCase))used.TryAdd(match.Groups[1].Value.ToLowerInvariant(),Where(file));
  }
  return new{root,eup=File.Exists(Path.Combine(root,"eup-stream","fxmanifest.lua")),used=used.OrderBy(x=>x.Key).Select(x=>new{letter=x.Key,where=x.Value}),model};
 }
 // Build every file of a FiveM resource. Paths are relative to the resource folder.
 Dictionary<string,byte[]> Resource(Item it,int variant,int slot,string mode,string resource,byte[] png){
  static byte[] Text(string s)=>System.Text.Encoding.UTF8.GetBytes(s.ReplaceLineEndings("\r\n")+"\r\n");
  var files=new Dictionary<string,byte[]>();
  string design=it.files[variant],steps="1. Put the "+resource+" folder in your server's resources folder. Keep it out of other clothing packs.\n2. Add this line to server.cfg, after your other clothing packs:\n   ensure "+resource+"\n3. Restart the server and FiveM.\n";
  if(mode=="addon"){
   int component=Addon.Component(it.kind);
   if(component<0)throw new Exception("Hats, glasses and other props can only be exported as a replacement for now.");
   string pack=it.name.Split('^')[0],old=it.name.Split('^')[1];
   if(!records.TryGetValue(pack,out var record))throw new Exception("The game's clothing record for this item was not found. Use a replacement export.");
   var match=garment.Match(old);string dlc=Addon.Dlc(it.gender,resource),full=Addon.Ped(it.gender)+"_"+dlc;
   var ending=Regex.Match(Path.GetFileNameWithoutExtension(design),@"_diff_\d+_[a-z](?<end>_[a-z]+)?$",RegexOptions.IgnoreCase).Groups["end"].Value.ToLowerInvariant();
   string texture=it.kind+"_diff_000_a"+ending;
   files["fxmanifest.lua"]=Text($"fx_version 'cerulean'\ngame 'gta5'\n\nfiles {{ '{full}.meta' }}\ndata_file 'SHOP_PED_APPAREL_META_FILE' '{full}.meta'");
   files[full+".meta"]=Text(Addon.Shop(it.gender,dlc));
   files["stream/"+full+".ymt"]=Addon.Record(RpfFile.GetFile<YmtFile>(record),it.kind,int.Parse(match.Groups["num"].Value),variant,dlc);
   files["stream/"+full+"^"+Regex.Replace(old,@"_\d{3,4}(?=_|$)","_000")+".ydd"]=Model(it.path);
   files["stream/"+full+"^"+texture+".ytd"]=Encode(design,png,texture);
   files["README.txt"]=Text($"Made with Veyra Studio\nNew clothing item: {it.gender}, component {component}, texture 0.\n\n{steps}\nFind it near the end of the list for component {component}. Other clothing packs may come after it.\nIt has its own files, so it does not replace anything.");
   return files;
  }
  string target=Path.GetFileNameWithoutExtension(it.files[slot]);
  if(!it.name.StartsWith("mp_",StringComparison.OrdinalIgnoreCase))throw new Exception("FiveM export requires a filename with its original mp_ prefix. Use YTD instead.");
  files["fxmanifest.lua"]=Text("fx_version 'cerulean'\ngame 'gta5'");
  files["stream/"+it.name.Split('^')[0]+"^"+target+".ytd"]=Encode(design,png,slot==variant?null:target);
  // The server may already stream another model in this slot, so ship the one the design was made on.
  if(mode=="zip")files["stream/"+it.name+".ydd"]=Model(it.path);
  files["README.txt"]=Text($"Made with Veyra Studio\nReplaces {it.name}, texture {slot} (letter {(char)('A'+slot)}).\n\n{steps}\nIf another pack uses the same texture letter, export to a free letter or as a new clothing item.");
  return files;
 }
 string Draft(string path)=>Path.Combine(data,(test?"studioTest_":"")+Hash(path)+".png");
 static byte[] Decode(string s)=>Convert.FromBase64String(s[(s.IndexOf(',')+1)..]);
 async void Message(object? sender,CoreWebView2WebMessageReceivedEventArgs e){
  if(!e.Source.StartsWith("https://veyra.local/index.html"))return;
  var m=JsonDocument.Parse(e.WebMessageAsJson).RootElement;
  int id=m.GetProperty("id").GetInt32();var cmd=m.GetProperty("cmd").GetString();
  void Reply(object? value,string? error=null){if(!IsDisposed)web.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new{id,value,error}));}
  if(cmd=="frame"){
   var action=m.GetProperty("action").GetString();
   Reply(WindowState==FormWindowState.Maximized);
   switch(action){
    case "close":BeginInvoke(Close);break;
    case "max":ToggleMax();break;
    case "min":WindowState=FormWindowState.Minimized;break;
    case "drag":StartDrag();break;
   }
   return;
  }
  if(cmd=="fonts"){
   using var installed=new System.Drawing.Text.InstalledFontCollection();
   Reply(installed.Families.Select(f=>f.Name).Where(n=>!n.StartsWith("@")).Distinct().OrderBy(n=>n).ToArray());return;
  }
  await gate.WaitAsync();
  try{
   if(cmd=="trashProject"&&!test){
    using var picker=new OpenFileDialog{Title="Choose a saved Veyra project to recycle",Filter="Veyra projects|*.veyra",InitialDirectory=desktop,CheckFileExists=true};
    if(picker.ShowDialog(this)!=DialogResult.OK){Reply(null);return;}
    var selected=Path.GetFullPath(picker.FileName);
    if(!Path.GetExtension(selected).Equals(".veyra",StringComparison.OrdinalIgnoreCase)||
       selected.StartsWith(data+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)||
       selected.StartsWith(gta+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)||
       File.GetAttributes(selected).HasFlag(FileAttributes.ReparsePoint)||
       new DriveInfo(Path.GetPathRoot(selected)!).DriveType!=DriveType.Fixed)
     throw new Exception("Choose a local .veyra project saved with Save as.");
    using(var doc=JsonDocument.Parse(File.ReadAllBytes(selected))){
     var obj=doc.RootElement;
     if(obj.ValueKind!=JsonValueKind.Object||!obj.TryGetProperty("version",out _)||!obj.TryGetProperty("layers",out var list)||list.ValueKind!=JsonValueKind.Array)
      throw new Exception("That file isn't a saved Veyra project.");
    }
    if(MessageBox.Show(this,"Move this saved project to the Recycle Bin? Your open design will stay in the editor.\n\n"+selected,"Veyra",MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes){Reply(null);return;}
    Microsoft.VisualBasic.FileIO.FileSystem.DeleteFile(selected,Microsoft.VisualBasic.FileIO.UIOption.OnlyErrorDialogs,Microsoft.VisualBasic.FileIO.RecycleOption.SendToRecycleBin,Microsoft.VisualBasic.FileIO.UICancelOption.ThrowException);
    Reply(Path.GetFileName(selected));return;
   }
   if(cmd=="finish"&&test){BeginInvoke(Close);return;}
   if(cmd=="test"&&test){
    File.AppendAllText(LogFile,m.GetProperty("s").GetString()+"\n");
    using var file=File.Create(Path.Combine(data,m.GetProperty("s").GetString()!.StartsWith("PAINT")?"paint.png":"preview.png"));await web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,file);Reply(true);return;
   }
   if(cmd is "scan" or "folder" or "more"){
    if(cmd=="folder"){
     using var pick=new FolderBrowserDialog{Description="Choose the GTA V Legacy folder containing GTA5.exe",UseDescriptionForTitle=true};
     if(pick.ShowDialog(this)!=DialogResult.OK){Reply(null);return;}
     if(!File.Exists(Path.Combine(pick.SelectedPath,"x64v.rpf")))throw new Exception("That folder is missing x64v.rpf");
     File.WriteAllText(Path.Combine(data,"game.txt"),pick.SelectedPath);
     Application.Restart();return;
    }
    int start=cmd=="more"?library.Count:0;
    string warning="";
    await Task.Run(()=>{
     if(cmd=="more"&&packs.TryDequeue(out var name)){
      try{ScanArchive(name);}catch{warning=name;}
     }else InitGame();
    });
    Reply(new{gta,warning,remaining=packs.Count,items=library.Skip(start).Select((a,i)=>new{i=i+start,a.name,a.gender,a.kind,a.source,variants=a.files.Select(Path.GetFileNameWithoutExtension)})});return;
   }
   if(cmd=="server"){
    if(!test){
     using var pick=new FolderBrowserDialog{Description="Choose your FiveM server's resources folder",UseDescriptionForTitle=true};
     if(pick.ShowDialog(this)!=DialogResult.OK){Reply(null);return;}
     var chosen=pick.SelectedPath;var inner=Path.Combine(chosen,"resources");
     if(Directory.Exists(inner))chosen=inner;
     else if(Path.GetFileName(chosen).Equals("eup-stream",StringComparison.OrdinalIgnoreCase))chosen=Path.GetDirectoryName(chosen)!;
     else if(!Path.GetFileName(chosen).Equals("resources",StringComparison.OrdinalIgnoreCase))throw new Exception("Choose the folder named resources in your FiveM server.");
     File.WriteAllText(ServerFile,chosen);
    }
    Reply(Server());return;
   }
   if(cmd=="importEup"&&!test){
    var home=Eup.Home(Server());
    string sourcePath;
    if(m.GetProperty("folder").GetBoolean()){
     using var pick=new FolderBrowserDialog{Description="Choose a ready-made clothing pack",UseDescriptionForTitle=true};
     if(pick.ShowDialog(this)!=DialogResult.OK){Reply(null);return;}
     sourcePath=pick.SelectedPath;
    }else{
     using var pick=new OpenFileDialog{Title="Add clothing to eup-stream",Filter="Clothing ZIP|*.zip"};
     if(pick.ShowDialog(this)!=DialogResult.OK){Reply(null);return;}
     sourcePath=pick.FileName;
    }
    var group=Regex.Replace(Path.GetFileNameWithoutExtension(sourcePath).ToLowerInvariant(),"[^a-z0-9_]","_");
    var plan=await Task.Run(()=>Eup.Plan(home,group,Eup.ReadPack(sourcePath),true));
    await Task.Run(()=>Eup.Install(home,plan,data));
    Reply(home);return;
   }
   var it=library[m.GetProperty("i").GetInt32()];var path=it.files[m.GetProperty("v").GetInt32()];
   string draft=Draft(path);
   if(cmd=="project"||cmd=="shot"){
    bool shot=cmd=="shot";string extension=shot?"png":"veyra";
    using var dialog=new SaveFileDialog{InitialDirectory=desktop,FileName="Veyra-"+it.kind+"-"+it.key[..5]+"."+extension,Filter=shot?"PNG image|*.png":"Veyra artwork|*.veyra"};
    if(!test&&dialog.ShowDialog(this)!=DialogResult.OK){Reply(null);return;}
    var file=test?Path.Combine(data,"test."+extension):dialog.FileName;
    if(file.StartsWith(gta+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)||!Path.GetExtension(file).Equals("."+extension,StringComparison.OrdinalIgnoreCase))throw new Exception("Choose a destination outside GTA with the correct extension.");
    var contents=shot?Decode(m.GetProperty("png").GetString()!):System.Text.Encoding.UTF8.GetBytes(m.GetProperty("project").GetRawText());
    var temp=file+Guid.NewGuid().ToString("N")+".tmp";
    File.WriteAllBytes(temp,contents);File.Move(temp,file,true);Reply(Path.GetFileName(file));return;
   }
   if(cmd=="save"){
    var bytes=System.Text.Encoding.UTF8.GetBytes(m.GetProperty("layers").GetRawText());
    draft+=".veyra";
    File.WriteAllBytes(draft+".tmp",bytes);File.Move(draft+".tmp",draft,true);Reply(true);return;
   }
   if(cmd=="check"){Reply(await Task.Run(()=>ServerCheck(it)));return;}
   if(cmd=="export"){
    var mode=m.GetProperty("mode").GetString()!;
    bool resource=mode is "zip" or "texture" or "addon";
    int source=m.GetProperty("v").GetInt32(),slot=m.TryGetProperty("slot",out var wanted)?wanted.GetInt32():source;
    if(slot<0||slot>=it.files.Length)throw new Exception("Choose a texture slot from the list.");
    var folder=m.TryGetProperty("name",out var given)?given.GetString()??"":"veyra_"+it.kind;
    if(resource&&!resourceName.IsMatch(folder))throw new Exception("Use 3 to 24 lowercase letters, numbers or underscores for the name.");
    bool install=resource&&m.TryGetProperty("install",out var direct)&&direct.GetBoolean();
    var ext=mode=="png"?"png":resource?"zip":"ytd";
    var name=it.name.Split('^')[0]+"^"+Path.GetFileNameWithoutExtension(path);
    if(resource&&m.TryGetProperty("eup",out var shared)&&shared.GetBoolean()){
     var destination=Eup.Home(Server());
     string? zipPath=null;
     if(!install){
      using var pick=new SaveFileDialog{FileName="Veyra-EUP-"+folder+".zip",Filter="FiveM ZIP|*.zip",InitialDirectory=desktop};
      if(pick.ShowDialog(this)!=DialogResult.OK){Reply(null);return;}
      zipPath=pick.FileName;
      if(!zipPath.EndsWith(".zip",StringComparison.OrdinalIgnoreCase)||zipPath.StartsWith(gta+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)||zipPath.StartsWith(destination+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new Exception("Save the ZIP outside GTA V and eup-stream.");
     }
     var pixels=Decode(m.GetProperty("png").GetString()!);
     await Task.Run(()=>{
      var plan=Eup.Plan(destination,folder,Resource(it,source,slot,mode,folder,pixels));
      if(zipPath==null)Eup.Install(destination,plan,data);else Eup.WriteZip(zipPath,plan);
     });
     Reply(zipPath??destination);return;
    }
    if(install){
     var root=Server();if(root=="")throw new Exception("Choose your server's resources folder first.");
     var home=Path.Combine(root,folder);
     if(Directory.EnumerateDirectories(root,folder,new EnumerationOptions{RecurseSubdirectories=true,IgnoreInaccessible=true}).Any(d=>!d.Equals(home,StringComparison.OrdinalIgnoreCase)))throw new Exception("Your server already has another folder named "+folder+". Pick a different name.");
     var mark=Path.Combine(home,"README.txt");
     if(Directory.Exists(home)&&!(File.Exists(mark)&&File.ReadAllText(mark).StartsWith("Made with Veyra Studio")))throw new Exception("Your server already has a resource named "+folder+". Pick a different name.");
     var image=Decode(m.GetProperty("png").GetString()!);
     await Task.Run(()=>{
      // Build everything first, so a failed export leaves the installed copy alone.
      var files=Resource(it,source,slot,mode,folder,image);
      var stream=Path.Combine(home,"stream");
      if(Directory.Exists(stream))foreach(var old in Directory.GetFiles(stream,"mp_*freemode_01*"))if(!files.ContainsKey("stream/"+Path.GetFileName(old)))File.Delete(old);
      foreach(var (file,contents) in files){
       var to=Path.Combine(home,file.Replace('/',Path.DirectorySeparatorChar));
       Directory.CreateDirectory(Path.GetDirectoryName(to)!);File.WriteAllBytes(to,contents);
      }
     });Reply(home);return;
    }
    var output=Path.Combine(data,"test."+ext);
    if(!test){
     using var dialog=new SaveFileDialog{FileName=(resource?folder:name)+"."+ext,Filter=$"{ext.ToUpper()}|*.{ext}",InitialDirectory=desktop};
     if(dialog.ShowDialog(this)!=DialogResult.OK){Reply(null);return;}
     output=dialog.FileName;
     if(output.StartsWith(gta+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)||!Path.GetExtension(output).Equals("."+ext,StringComparison.OrdinalIgnoreCase))throw new Exception("Save outside the game folder with the selected file extension.");
    }
    var png=Decode(m.GetProperty("png").GetString()!);
    await Task.Run(()=>{
     var bytes=png;
     if(mode=="ytd")bytes=Encode(path,png);
     if(resource){
      using var mem=new MemoryStream();
      using(var zip=new ZipArchive(mem,ZipArchiveMode.Create,true)){
       foreach(var (file,contents) in Resource(it,source,slot,mode,folder,png)){using var stream=zip.CreateEntry(folder+"/"+file).Open();stream.Write(contents);}
      }
      bytes=mem.ToArray();
     }
     var tmp=output+"."+Guid.NewGuid().ToString("N")+".tmp";File.WriteAllBytes(tmp,bytes);File.Move(tmp,output,true);
    });Reply(Path.GetFileName(output));return;
   }
   if(cmd=="mesh"){Reply(await Task.Run(()=>Mesh(it.path)));return;}
   if(cmd=="texture"){
    var prior=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Verya",Path.GetFileName(draft));
    if(!test&&!File.Exists(draft+".veyra")&&!File.Exists(draft)){
     if(File.Exists(prior+".verya"))File.Copy(prior+".verya",draft+".veyra");
     else if(File.Exists(prior))File.Copy(prior,draft);
    }
    Reply(await Task.Run(()=>new{baseImage=Picture(it.path,path),layers=File.Exists(draft+".veyra")?File.ReadAllText(draft+".veyra"):null,paint=File.Exists(draft)?"data:image/png;base64,"+Convert.ToBase64String(File.ReadAllBytes(draft)):null}));return;}
   if(cmd=="thumb"){Reply(await Task.Run(()=>Picture(it.path,path,128)));return;}
   Reply(null,"Unknown command");
  }catch(Exception ex){if(test)File.AppendAllText(LogFile,ex.ToString());Reply(null,ex.Message);}
  finally{gate.Release();}
 }
}