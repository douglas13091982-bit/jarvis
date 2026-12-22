using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;
using System.Threading;

// One request per process. The parent sends data on stdin, never a shell command.
class Operator {
    const string Blocked="powershell|cmd$|terminal|pwsh|regedit|taskmgr|conhost|credential|consent|jarvis|mmc$|wscript|cscript";
    [DllImport("user32")] static extern bool SetProcessDPIAware();
    [DllImport("user32")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32")] static extern bool ShowWindow(IntPtr h, int state);
    [DllImport("user32")] static extern bool MoveWindow(IntPtr h, int x, int y, int width, int height, bool paint);
    [DllImport("user32")] static extern uint GetWindowThreadProcessId(IntPtr h,out int pid);
    [DllImport("user32")] static extern IntPtr WindowFromPoint(Point point);
    [DllImport("user32")] static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
    [DllImport("user32")] static extern bool SetCursorPos(int x,int y);
    [DllImport("user32")] static extern uint SendInput(uint count,INPUT[] events,int size);
    [StructLayout(LayoutKind.Sequential)] struct INPUT {public uint type;public Payload payload;}
    [StructLayout(LayoutKind.Explicit)] struct Payload {[FieldOffset(0)]public Mouse mouse;[FieldOffset(0)]public Key key;}
    [StructLayout(LayoutKind.Sequential)] struct Mouse {public int x,y;public uint data,flags,time;public UIntPtr extra;}
    [StructLayout(LayoutKind.Sequential)] struct Key {public ushort vk,scan;public uint flags,time;public UIntPtr extra;}
    static IntPtr target;
    static int pid;
    static Rectangle bounds;
    static int Owner(IntPtr h){int p;GetWindowThreadProcessId(h,out p);return p;}
    static void Guard(){if(target==IntPtr.Zero||target!=GetForegroundWindow()||Owner(target)!=pid||!Screen.FromHandle(target).Primary)throw new Exception();}
    static void Send(params INPUT[] input){Guard();if(SendInput((uint)input.Length,input,Marshal.SizeOf(typeof(INPUT)))!=input.Length)throw new Exception();}
    static INPUT K(ushort vk,ushort scan,uint flags){INPUT i=new INPUT();i.type=1;i.payload.key.vk=vk;i.payload.key.scan=scan;i.payload.key.flags=flags;return i;}
    static INPUT M(uint flags,int delta){INPUT i=new INPUT();i.payload.mouse.flags=flags;i.payload.mouse.data=unchecked((uint)delta);return i;}
    static int Scale(int value,int size){if(value<0||value>999)throw new Exception();return (int)Math.Round(value*(size-1)/999.0);}
    static void PointAt(int x,int y){
        Guard();Point p=new Point(Scale(x,bounds.Width),Scale(y,bounds.Height));
        if(Owner(GetAncestor(WindowFromPoint(p),2))!=pid||!SetCursorPos(p.X,p.Y))throw new Exception();
    }
    static void Prepare(string name,long requested){
        IntPtr h=new IntPtr(requested);
        if(requested==0){
            string[] names=name=="notepad"?new[]{"notepad"}:name=="paint"?new[]{"mspaint","Paint"}:name=="calc"?new[]{"CalculatorApp","Calculator","Win32Calc"}:new string[0];
            for(int attempt=0;attempt<25&&h==IntPtr.Zero;attempt++){
                foreach(string n in names)foreach(Process p in Process.GetProcessesByName(n)){
                    if(p.MainWindowHandle!=IntPtr.Zero){h=p.MainWindowHandle;if(h==GetForegroundWindow())break;}
                }
                if(h==IntPtr.Zero)Thread.Sleep(120);
            }
        }
        if(h==IntPtr.Zero)throw new Exception();
        target=h;pid=Owner(h);
        string proc=Process.GetProcessById(pid).ProcessName.ToLowerInvariant();
        if(System.Text.RegularExpressions.Regex.IsMatch(proc,Blocked))throw new Exception();
        ShowWindow(h,9);
        if(!Screen.FromHandle(h).Primary)MoveWindow(h,12,12,bounds.Width-40,bounds.Height-80,true);
        ShowWindow(h,3);SetForegroundWindow(h);Thread.Sleep(350);Guard();
        Console.WriteLine(h.ToInt64()+":"+pid);
    }
    // Prende a ação à janela que já está na frente, sem mover nem maximizar.
    static void Front(){
        IntPtr h=GetForegroundWindow();
        if(h==IntPtr.Zero)throw new Exception();
        target=h;pid=Owner(h);
        string proc=Process.GetProcessById(pid).ProcessName.ToLowerInvariant();
        if(System.Text.RegularExpressions.Regex.IsMatch(proc,Blocked))throw new Exception();
        Guard();
        Console.WriteLine(h.ToInt64()+":"+pid);
    }
    static void Capture(){
        Guard();
        using(Bitmap full=new Bitmap(bounds.Width,bounds.Height)){
            using(Graphics g=Graphics.FromImage(full))g.CopyFromScreen(0,0,0,0,full.Size);
            Guard();
            int width=Math.Min(1280,full.Width);
            using(Bitmap scaled=new Bitmap(full,width,full.Height*width/full.Width))
            using(MemoryStream ms=new MemoryStream()){
                scaled.Save(ms,ImageFormat.Png);Console.Write(Convert.ToBase64String(ms.ToArray()));
            }
        }
    }
    [STAThread] static int Main(){
        try{
            SetProcessDPIAware();bounds=Screen.PrimaryScreen.Bounds;
            string op=Console.ReadLine();
            if(op=="front"){Front();return 0;}
            if(op=="test"){Console.WriteLine(Scale(999,1280));return 0;}
            if(op=="prepare"){Prepare(Console.ReadLine(),long.Parse(Console.ReadLine()));return 0;}
            string[] binding=Console.ReadLine().Split(':');target=new IntPtr(long.Parse(binding[0]));pid=int.Parse(binding[1]);Guard();
            if(op=="capture"){Capture();return 0;}
            int x=int.Parse(Console.ReadLine()),y=int.Parse(Console.ReadLine());
            string value=Encoding.UTF8.GetString(Convert.FromBase64String(Console.ReadLine()));
            if(x>=0)PointAt(x,y);
            if(op=="type"){
                if(x>=0)Send(M(2,0),M(4,0));
                foreach(char c in value){if(Char.IsControl(c))throw new Exception();Send(K(0,c,4),K(0,c,6));}
            }else if(op=="key"){
                ushort k=ushort.Parse(value);Send(K(k,0,0),K(k,0,2));
            }else if(op=="hotkey"){
                ushort k=ushort.Parse(value);Send(K(17,0,0),K(k,0,0),K(k,0,2),K(17,0,2));
            }else if(op=="scroll")Send(M(2048,int.Parse(value)));
            else if(op=="right_click")Send(M(8,0),M(16,0));
            else if(op=="middle_click")Send(M(32,0),M(64,0));
            else if(op=="click"||op=="double_click"||op=="triple_click"){
                int count=op=="click"?1:op=="double_click"?2:3;
                for(int i=0;i<count;i++)Send(M(2,0),M(4,0));
            }else if(op=="drag_and_drop"){
                string[] end=value.Split(',');
                Point to=new Point(Scale(int.Parse(end[0]),bounds.Width),Scale(int.Parse(end[1]),bounds.Height));
                if(Owner(GetAncestor(WindowFromPoint(to),2))!=pid)throw new Exception();
                INPUT movement=M(32769,0);movement.payload.mouse.x=to.X*65535/(bounds.Width-1);movement.payload.mouse.y=to.Y*65535/(bounds.Height-1);
                Send(M(2,0),movement,M(4,0));
            }else if(op!="move")throw new Exception();
            return 0;
        }catch{return 2;}
    }
}
