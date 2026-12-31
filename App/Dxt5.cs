// Small DXT5 encoder. A quarter of the raw size, so FiveM can stream HD textures.
static class Dxt5 {
 public static byte[] Encode(byte[] bgra,int width,int height){
  var result=new byte[width*height];
  Parallel.For(0,height/4,row=>{
   var px=new float[48];var alpha=new int[16];
   for(int column=0;column<width/4;column++){
    for(int i=0;i<16;i++){
     int p=((row*4+i/4)*width+column*4+i%4)*4;
     px[i*3]=bgra[p+2];px[i*3+1]=bgra[p+1];px[i*3+2]=bgra[p];alpha[i]=bgra[p+3];
    }
    var block=result.AsSpan((row*(width/4)+column)*16,16);
    BitConverter.TryWriteBytes(block,Alpha(alpha));
    BitConverter.TryWriteBytes(block[8..],Colour(px));
   }
  });
  return result;
 }
 static ulong Alpha(int[] v){
  int high=v.Max(),low=v.Min();
  ulong bits=(ulong)high|(ulong)low<<8;
  if(high==low)return bits;
  for(int i=0;i<16;i++){
   int step=(int)Math.Round((high-v[i])*7.0/(high-low));
   bits|=(ulong)(step==0?0:step==7?1:step+1)<<(16+i*3);
  }
  return bits;
 }
 static ulong Colour(float[] px){
  var mean=new float[3];for(int i=0;i<48;i++)mean[i%3]+=px[i]/16;
  var cov=new float[9];
  for(int i=0;i<16;i++)for(int a=0;a<3;a++)for(int b=0;b<3;b++)cov[a*3+b]+=(px[i*3+a]-mean[a])*(px[i*3+b]-mean[b]);
  // Start from the channel that varies most, then find the block's main axis.
  int widest=0;for(int a=1;a<3;a++)if(cov[a*4]>cov[widest*4])widest=a;
  var axis=new[]{cov[widest*3],cov[widest*3+1],cov[widest*3+2]};
  for(int step=0;step<8;step++){
   var next=new float[3];
   for(int a=0;a<3;a++)for(int b=0;b<3;b++)next[a]+=cov[a*3+b]*axis[b];
   float length=MathF.Sqrt(next[0]*next[0]+next[1]*next[1]+next[2]*next[2]);if(length<1e-6f)break;
   for(int a=0;a<3;a++)axis[a]=next[a]/length;
  }
  float norm=MathF.Sqrt(axis[0]*axis[0]+axis[1]*axis[1]+axis[2]*axis[2]);
  if(norm>0)for(int a=0;a<3;a++)axis[a]/=norm;
  float low=0,high=0;
  for(int i=0;i<16;i++){
   float t=0;for(int a=0;a<3;a++)t+=(px[i*3+a]-mean[a])*axis[a];
   low=Math.Min(low,t);high=Math.Max(high,t);
  }
  var lo=new float[3];var hi=new float[3];
  for(int a=0;a<3;a++){lo[a]=mean[a]+axis[a]*low;hi[a]=mean[a]+axis[a]*high;}
  float best=float.MaxValue;ulong result=0;
  var palette=new float[12];var index=new int[16];
  for(int pass=0;pass<4;pass++){
   int a=Pack(hi),b=Pack(lo);Unpack(a,palette,0);Unpack(b,palette,3);
   for(int c=0;c<3;c++){palette[6+c]=(2*palette[c]+palette[3+c])/3;palette[9+c]=(palette[c]+2*palette[3+c])/3;}
   float error=0;
   for(int i=0;i<16;i++){
    float closest=float.MaxValue;
    for(int k=0;k<4;k++){
     float d=0;for(int c=0;c<3;c++){float e=px[i*3+c]-palette[k*3+c];d+=e*e;}
     if(d<closest){closest=d;index[i]=k;}
    }
    error+=closest;
   }
   if(error<best){
    best=error;
    // Put the larger end first, as every decoder expects for four colours.
    bool swap=a<b;result=(ulong)(swap?b:a)|(ulong)(swap?a:b)<<16;
    if(a!=b)for(int i=0;i<16;i++)result|=(ulong)(swap?index[i]^1:index[i])<<(32+i*2);
   }
   // Least-squares fit of both ends to the chosen steps.
   float aa=0,ab=0,bb=0;var x=new float[3];var y=new float[3];
   for(int i=0;i<16;i++){
    float t=index[i]switch{0=>0,1=>1,2=>1/3f,_=>2/3f},s=1-t;aa+=s*s;ab+=s*t;bb+=t*t;
    for(int c=0;c<3;c++){x[c]+=s*px[i*3+c];y[c]+=t*px[i*3+c];}
   }
   float det=aa*bb-ab*ab;if(MathF.Abs(det)<1e-5f)break;
   for(int c=0;c<3;c++){hi[c]=(bb*x[c]-ab*y[c])/det;lo[c]=(aa*y[c]-ab*x[c])/det;}
  }
  return result;
 }
 static int Pack(float[] v)=>Level(v[0],31)<<11|Level(v[1],63)<<5|Level(v[2],31);
 static int Level(float v,int max)=>Math.Clamp((int)MathF.Round(v*max/255),0,max);
 static void Unpack(int v,float[] to,int at){
  int r=v>>11,g=v>>5&63,b=v&31;
  to[at]=r<<3|r>>2;to[at+1]=g<<2|g>>4;to[at+2]=b<<3|b>>2;
 }
}
