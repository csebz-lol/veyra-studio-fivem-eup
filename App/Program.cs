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
 string Picture(string path,int thumb=0){
  var t=ReadTex(path).TextureDict.Textures.data_items[0];
  var pixels=DDSIO.GetPixels(t,0);
  using var bmp=new Bitmap(t.Width,t.Height,PixelFormat.Format32bppArgb);
  var b=bmp.LockBits(new Rectangle(0,0,t.Width,t.Height),ImageLockMode.WriteOnly,bmp.PixelFormat);
  try{Marshal.Copy(pixels,0,b.Scan0,t.Width*t.Height*4);}finally{bmp.UnlockBits(b);}
  using var ms=new MemoryStream();
  if(thumb>0){using var small=new Bitmap(bmp,thumb,thumb);small.Save(ms,ImageFormat.Png);}else bmp.Save(ms,ImageFormat.Png);
  return "data:image/png;base64,"+Convert.ToBase64String(ms.ToArray());
 }
 byte[] Encode(string path,byte[] png){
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
   if(cmd=="export"){
    var mode=m.GetProperty("mode").GetString();
    bool resource=mode is "zip" or "texture";
    var ext=mode=="png"?"png":resource?"zip":"ytd";
    var name=it.name.Split('^')[0]+"^"+Path.GetFileNameWithoutExtension(path);
    if(resource&&!name.StartsWith("mp_",StringComparison.OrdinalIgnoreCase))throw new Exception("FiveM export requires a filename with its original mp_ prefix. Use YTD instead.");
    var output=Path.Combine(data,"test."+ext);
    if(!test){
     using var dialog=new SaveFileDialog{FileName=(resource?"veyra_"+it.kind+"_"+it.key[..5].ToLower():name)+"."+ext,Filter=$"{ext.ToUpper()}|*.{ext}",InitialDirectory=desktop};
     if(dialog.ShowDialog(this)!=DialogResult.OK){Reply(null);return;}
     output=dialog.FileName;
     if(output.StartsWith(gta+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)||!Path.GetExtension(output).Equals("."+ext,StringComparison.OrdinalIgnoreCase))throw new Exception("Save outside the game folder with the selected file extension.");
    }
    var png=Decode(m.GetProperty("png").GetString()!);
    await Task.Run(()=>{
     var bytes=mode=="png"?png:Encode(path,png);
     if(resource){
      using var mem=new MemoryStream();
      using(var zip=new ZipArchive(mem,ZipArchiveMode.Create,true)){
       var root="veyra_"+it.kind+"_"+it.key[..5].ToLower()+"/";
       using(var sw=new StreamWriter(zip.CreateEntry(root+"fxmanifest.lua").Open()))sw.WriteLine("fx_version 'cerulean'\ngame 'gta5'");
       using(var stream=zip.CreateEntry(root+"stream/"+name+".ytd").Open())stream.Write(bytes);
       // The server may already stream another model in this slot, so ship the one the design was made on.
       if(mode=="zip")using(var stream=zip.CreateEntry(root+"stream/"+it.name+".ydd").Open())stream.Write(Model(it.path));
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
    Reply(await Task.Run(()=>new{baseImage=Picture(path),layers=File.Exists(draft+".veyra")?File.ReadAllText(draft+".veyra"):null,paint=File.Exists(draft)?"data:image/png;base64,"+Convert.ToBase64String(File.ReadAllBytes(draft)):null}));return;}
   if(cmd=="thumb"){Reply(await Task.Run(()=>Picture(path,128)));return;}
   Reply(null,"Unknown command");
  }catch(Exception ex){if(test)File.AppendAllText(LogFile,ex.ToString());Reply(null,ex.Message);}
  finally{gate.Release();}
 }
}