using CodeWalker.GameFiles;
using System.Text.RegularExpressions;
using System.Xml;

// Describes one new clothing item, so a design gets its own place in the menu
// instead of replacing an item another pack may also replace.
static class Addon {
 static readonly string[] components=["head","berd","hair","uppr","lowr","hand","feet","teef","accs","task","decl","jbib"];
 public static int Component(string kind)=>Array.IndexOf(components,kind);
 public static string Ped(string gender)=>gender=="Female"?"mp_f_freemode_01":"mp_m_freemode_01";
 public static string Dlc(string gender,string name)=>(gender=="Female"?"mp_f_":"mp_m_")+name;
 static XmlElement Child(XmlNode n,string name)=>n[name]??throw new Exception("The game's clothing record is missing "+name+".");
 static int Value(XmlNode n,string name)=>(int)uint.Parse(Child(n,name).GetAttribute("value"));

 // Copy this item's own settings from the game's record. They cover skin, cloth and heel behaviour.
 public static byte[] Record(YmtFile source,string kind,int drawable,int texture,string dlc){
  var game=new XmlDocument();game.LoadXml(MetaXml.GetXml(source,out _));
  var root=game.DocumentElement!;int component=Component(kind);
  if(component<0||root.Name!="CPedVariationInfo")throw new Exception("This item cannot become a new clothing item. Use a replacement export.");
  int group=int.Parse(Child(root,"availComp").InnerText.Split(' ',StringSplitOptions.RemoveEmptyEntries)[component]);
  var groups=Child(root,"aComponentData3").ChildNodes;
  if(group>=groups.Count)throw new Exception("The game's clothing record does not list this item.");
  var drawables=Child(groups[group]!,"aDrawblData3").ChildNodes;
  if(drawable>=drawables.Count)throw new Exception("The game's clothing record does not list this item.");
  var item=drawables[drawable]!;
  if(Child(Child(item,"clothData"),"ownsCloth").GetAttribute("value")=="true")throw new Exception("This item has moving cloth, which a new clothing item does not support yet. Use a replacement export.");
  var textures=Child(item,"aTexData").ChildNodes;
  int race=texture<textures.Count?Value(textures[texture]!,"texId"):0;
  XmlNode? info=null;
  foreach(XmlNode c in Child(root,"compInfos").ChildNodes)if(Value(c,"pedXml_compIdx")==component&&Value(c,"pedXml_drawblIdx")==drawable){info=c;break;}
  string mods=info==null?"0 0 0 0 0":Child(info,"pedXml_expressionMods").InnerText.Trim();
  string available=string.Join(" ",Enumerable.Range(0,12).Select(i=>i==component?0:255));
  var xml=new XmlDocument();
  xml.LoadXml($"""
  <CPedVariationInfo name="{dlc}">
   <bHasTexVariations value="false" /><bHasDrawblVariations value="false" /><bHasLowLODs value="false" /><bIsSuperLOD value="false" />
   <availComp>{available}</availComp>
   <aComponentData3 itemType="CPVComponentData"><Item><numAvailTex value="1" />
    <aDrawblData3 itemType="CPVDrawblData"><Item>
     <propMask value="{Value(item,"propMask")}" /><numAlternatives value="0" />
     <aTexData itemType="CPVTextureData"><Item><texId value="{race}" /><distribution value="255" /></Item></aTexData>
     <clothData><ownsCloth value="false" /></clothData>
    </Item></aDrawblData3>
   </Item></aComponentData3>
   <aSelectionSets itemType="CPedSelectionSet" />
   <compInfos itemType="CComponentInfo"><Item>
    <pedXml_audioID /><pedXml_audioID2 /><pedXml_expressionMods>{mods}</pedXml_expressionMods>
    <flags value="0" /><inclusions>0</inclusions><exclusions>0</exclusions>
    <pedXml_vfxComps>PV_COMP_HEAD</pedXml_vfxComps><pedXml_flags value="0" />
    <pedXml_compIdx value="{component}" /><pedXml_drawblIdx value="0" />
   </Item></compInfos>
   <propInfo><numAvailProps value="0" /><aPropMetaData itemType="CPedPropMetaData" /><aAnchors itemType="CAnchorProps" /></propInfo>
   <dlcName>hash_{JenkHash.GenHash(dlc):X8}</dlcName>
  </CPedVariationInfo>
  """);
  var bytes=XmlMeta.GetRSCData(xml);
  // Read the file back before trusting it.
  var copy=bytes.ToArray();var entry=RpfFile.CreateResourceFileEntry(ref copy,0);entry.Name=dlc+".ymt";
  var check=new YmtFile();check.Load(ResourceBuilder.Decompress(copy),entry);
  var read=new XmlDocument();read.LoadXml(MetaXml.GetXml(check,out _));
  static string Flat(XmlDocument d)=>Regex.Replace(d.DocumentElement!.OuterXml,@">\s+<","><").ToLowerInvariant();
  string expected=Flat(xml),actual=Flat(read);
  // The reader may print the name instead of its hash.
  string hash=$"hash_{JenkHash.GenHash(dlc):X8}".ToLowerInvariant();
  if(expected.Replace(hash,dlc)!=actual.Replace(hash,dlc))throw new Exception("Clothing record verification failed.");
  return bytes;
 }
 public static string Shop(string gender,string dlc)=>$"""
  <?xml version="1.0" encoding="UTF-8"?>
  <ShopPedApparel>
   <pedName>{Ped(gender)}</pedName>
   <dlcName>{dlc}</dlcName>
   <fullDlcName>{Ped(gender)}_{dlc}</fullDlcName>
   <eCharacter>{(gender=="Female"?"SCR_CHAR_MULTIPLAYER_F":"SCR_CHAR_MULTIPLAYER")}</eCharacter>
   <creatureMetaData></creatureMetaData>
   <pedOutfits></pedOutfits>
   <pedComponents></pedComponents>
   <pedProps></pedProps>
  </ShopPedApparel>
  """;
}
