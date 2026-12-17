"use strict";
/* ============================================================
   Windows 98 模拟系统 · 第十模块
   1. 真实 PE 装载器：可执行文件按二进制（十六进制）保存，
      启动时解码字节 → 解析 MZ/PE 头 → 读导入表 → 逐个装载 DLL
   2. 系统依赖：缺少或损坏的 DLL 会让程序真的打不开
   3. 十六进制编辑器 / 依赖查看器 / 装载器监视器 / 内核转储查看
   4. VK 虚拟内核 1.2.1998：模块装载器、引用计数、转储
   ============================================================ */
(function(){
  var W = window;

  /* ---------------- 一、字节工具 ---------------- */
  function fnv32(str){
    var h = 2166136261;
    str = String(str == null ? '' : str);
    for(var i = 0; i < str.length; i++){
      h ^= str.charCodeAt(i) & 0xFF;
      h = (h * 16777619) >>> 0;
    }
    return h >>> 0;
  }
  function hex2(n){ return ('0' + (n & 255).toString(16).toUpperCase()).slice(-2); }
  function bytesToHex(u8, sep){
    var s = [], i;
    for(i = 0; i < u8.length; i++) s.push(hex2(u8[i]));
    return s.join(sep == null ? '' : sep);
  }
  function hexToBytes(str){
    var clean = String(str || '').replace(/[^0-9a-fA-F]/g, '');
    if(clean.length % 2) clean += '0';
    var out = new Uint8Array(clean.length / 2);
    for(var i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16);
    return out;
  }
  function encodeText(str){
    str = String(str == null ? '' : str);
    var out = [];
    for(var i = 0; i < str.length; i++){
      var c = str.charCodeAt(i);
      if(c < 0x80){ out.push(c); }
      else if(c < 0x800){ out.push(0xC0 | (c >> 6), 0x80 | (c & 63)); }
      else if(c >= 0xD800 && c <= 0xDBFF && i + 1 < str.length){
        var c2 = str.charCodeAt(i + 1);
        if(c2 >= 0xDC00 && c2 <= 0xDFFF){
          var cp = 0x10000 + ((c - 0xD800) << 10) + (c2 - 0xDC00);
          out.push(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
          i++;
        } else out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      }
      else out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return new Uint8Array(out);
  }
  function decodeText(u8){
    var s = '', i = 0;
    while(i < u8.length){
      var b = u8[i++];
      if(b < 0x80) s += String.fromCharCode(b);
      else if(b >= 0xC0 && b < 0xE0 && i < u8.length) s += String.fromCharCode(((b & 31) << 6) | (u8[i++] & 63));
      else if(b >= 0xE0 && b < 0xF0 && i + 1 < u8.length) s += String.fromCharCode(((b & 15) << 12) | ((u8[i++] & 63) << 6) | (u8[i++] & 63));
      else if(b >= 0xF0 && i + 2 < u8.length){
        var cp = ((b & 7) << 18) | ((u8[i++] & 63) << 12) | ((u8[i++] & 63) << 6) | (u8[i++] & 63);
        cp -= 0x10000;
        s += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 1023));
      } else s += '?';
    }
    return s;
  }

  /* ---------------- 二、导入表：函数名与程序依赖 ---------------- */
  var FUNCS = {
    'KERNEL32.DLL': ['GetModuleHandleA','GetCommandLineA','CreateFileA','ReadFile','WriteFile','CloseHandle','GetTickCount','VirtualAlloc','ExitProcess','LoadLibraryA','GetProcAddress','LocalAlloc','LocalFree'],
    'USER32.DLL': ['MessageBoxA','CreateWindowExA','RegisterClassA','GetMessageA','TranslateMessage','DispatchMessageA','LoadIconA','LoadCursorA','SetWindowTextA','InvalidateRect'],
    'GDI32.DLL': ['CreatePen','CreateSolidBrush','BitBlt','TextOutA','GetStockObject','SelectObject','Rectangle','GetDeviceCaps'],
    'SHELL32.DLL': ['ShellExecuteA','SHGetFileInfoA','SHBrowseForFolderA','DragAcceptFiles'],
    'COMDLG32.DLL': ['GetOpenFileNameA','GetSaveFileNameA','ChooseColorA','ChooseFontA','PrintDlgA'],
    'COMCTL32.DLL': ['InitCommonControls','InitCommonControlsEx','CreateToolbarEx','CreateStatusWindowA','PropertySheetA'],
    'MSVCRT.DLL': ['malloc','free','printf','fopen','fclose','memcpy','strlen','exit'],
    'OLE32.DLL': ['CoInitialize','CoCreateInstance','CoUninitialize','OleInitialize'],
    'OLEAUT32.DLL': ['SysAllocString','VariantInit','VariantClear'],
    'ADVAPI32.DLL': ['RegOpenKeyExA','RegQueryValueExA','RegSetValueExA','RegCloseKey'],
    'WINMM.DLL': ['sndPlaySoundA','timeGetTime','mciSendStringA','waveOutOpen'],
    'MPR.DLL': ['WNetGetConnectionA','WNetAddConnectionA','WNetOpenEnumA'],
    'WININET.DLL': ['InternetOpenA','InternetOpenUrlA','InternetReadFile','InternetCloseHandle'],
    'URLMON.DLL': ['URLDownloadToFileA','CreateURLMoniker'],
    'VERSION.DLL': ['GetFileVersionInfoA','GetFileVersionInfoSizeA','VerQueryValueA'],
    'RICHED20.DLL': ['CreateTextServices','IID_ITextServices'],
    'MSVFW32.DLL': ['AVIFileInit','DrawDibOpen'],
    'AVIFIL32.DLL': ['AVIFileInit','AVIFileOpenA','AVIStreamGetFrame'],
    'LZ32.DLL': ['LZCopy','LZInit','LZClose'],
    'NETAPI32.DLL': ['NetUserGetInfo','NetShareEnum'],
    'WSOCK32.DLL': ['WSAStartup','socket','connect','send','recv'],
    'IMM32.DLL': ['ImmGetContext','ImmSetCompositionWindow'],
    'OLECLI.DLL': ['OleClone','OleSave'],
    'OLEDLG.DLL': ['OleUIInsertObjectA','OleUIPasteSpecialA']
  };

  /* 程序 → 额外依赖（KERNEL32/USER32/GDI32 为隐含基础依赖） */
  var PROGRAM_DLLS = {
    'NOTEPAD.EXE': ['COMDLG32.DLL','SHELL32.DLL'],
    'WORDPAD.EXE': ['COMDLG32.DLL','SHELL32.DLL','COMCTL32.DLL','RICHED20.DLL'],
    'MSPAINT.EXE': ['COMCTL32.DLL','SHELL32.DLL','COMDLG32.DLL'],
    'CALC.EXE': [],
    'IEXPLORE.EXE': ['WININET.DLL','URLMON.DLL','SHELL32.DLL','COMCTL32.DLL','OLE32.DLL','WSOCK32.DLL'],
    'MSIMN.EXE': ['WININET.DLL','URLMON.DLL','SHELL32.DLL','COMCTL32.DLL','OLE32.DLL','MPR.DLL','WSOCK32.DLL'],
    'MPLAYER.EXE': ['WINMM.DLL','AVIFIL32.DLL','MSVFW32.DLL','OLE32.DLL'],
    'REGEDIT.EXE': ['ADVAPI32.DLL','SHELL32.DLL'],
    'SFC.EXE': ['SHELL32.DLL','COMCTL32.DLL'],
    'SCANDISK.EXE': ['COMCTL32.DLL','SHELL32.DLL'],
    'DEFRAG.EXE': ['COMCTL32.DLL','SHELL32.DLL'],
    'WINFILE.EXE': ['COMCTL32.DLL','SHELL32.DLL'],
    'CONTROL.EXE': ['COMCTL32.DLL','SHELL32.DLL','ADVAPI32.DLL'],
    'TASKMON.EXE': ['COMCTL32.DLL','SHELL32.DLL'],
    'WINMINE.EXE': ['WINMM.DLL','COMCTL32.DLL'],
    'SOL.EXE': ['WINMM.DLL','COMCTL32.DLL'],
    'FREECELL.EXE': ['WINMM.DLL','COMCTL32.DLL'],
    'CL.EXE': ['MSVCRT.DLL','ADVAPI32.DLL'],
    'LINK.EXE': ['MSVCRT.DLL','ADVAPI32.DLL'],
    'MSDEV.EXE': ['MSVCRT.DLL','COMCTL32.DLL','SHELL32.DLL','OLE32.DLL'],
    'WSCRIPT.EXE': ['OLE32.DLL','OLEAUT32.DLL','ADVAPI32.DLL'],
    'CSCRIPT.EXE': ['OLE32.DLL','OLEAUT32.DLL'],
    'PYTHON.EXE': ['MSVCRT.DLL'],
    'JAVAC.EXE': ['MSVCRT.DLL'],
    'JAVA.EXE': ['MSVCRT.DLL'],
    'DCC32.EXE': ['MSVCRT.DLL','COMCTL32.DLL'],
    'CSC.EXE': ['MSVCRT.DLL','OLE32.DLL'],
    'COMMAND.COM': ['KERNEL32.DLL'],
    'RUNDLL32.EXE': ['KERNEL32.DLL','USER32.DLL'],
    /* 中文文件名版本（开始菜单/资源管理器里实际双击的是这些） */
    '记事本.EXE': ['COMDLG32.DLL','SHELL32.DLL'],
    '写字板.EXE': ['COMDLG32.DLL','SHELL32.DLL','COMCTL32.DLL','RICHED20.DLL'],
    '画图.EXE': ['COMCTL32.DLL','SHELL32.DLL','COMDLG32.DLL'],
    '计算器.EXE': [],
    '注册表编辑器.EXE': ['ADVAPI32.DLL','SHELL32.DLL'],
    '系统文件检查器.EXE': ['SHELL32.DLL','COMCTL32.DLL'],
    '磁盘扫描程序.EXE': ['COMCTL32.DLL','SHELL32.DLL'],
    '磁盘碎片整理.EXE': ['COMCTL32.DLL','SHELL32.DLL'],
    '扫雷.EXE': ['WINMM.DLL','COMCTL32.DLL'],
    '纸牌.EXE': ['WINMM.DLL','COMCTL32.DLL'],
    '空当接龙.EXE': ['WINMM.DLL','COMCTL32.DLL'],
    '弹球.EXE': ['WINMM.DLL','COMCTL32.DLL'],
    '红心大战.EXE': ['WINMM.DLL','COMCTL32.DLL','WSOCK32.DLL'],
    '任务管理器.EXE': ['COMCTL32.DLL','SHELL32.DLL'],
    '设备管理器.EXE': ['COMCTL32.DLL','SHELL32.DLL','ADVAPI32.DLL'],
    '系统监视器.EXE': ['COMCTL32.DLL','SHELL32.DLL'],
    '系统还原.EXE': ['COMCTL32.DLL','SHELL32.DLL','ADVAPI32.DLL'],
    '系统信息.EXE': ['COMCTL32.DLL','SHELL32.DLL'],
    '命令提示符.EXE': ['SHELL32.DLL'],
    '音量控制.EXE': ['WINMM.DLL','COMCTL32.DLL'],
    '字体查看器.EXE': ['COMCTL32.DLL','SHELL32.DLL'],
    '用户和密码.EXE': ['ADVAPI32.DLL','COMCTL32.DLL','SHELL32.DLL'],
    '启动菜单.EXE': [],
    '剪贴板查看器.EXE': ['SHELL32.DLL'],
    '电话拨号程序.EXE': ['WINMM.DLL','MPR.DLL','COMCTL32.DLL'],
    '字符映射表.EXE': ['SHELL32.DLL'],
    '时钟.EXE': ['WINMM.DLL'],
    '日历.EXE': ['COMCTL32.DLL'],
    '单位换算器.EXE': [],
    'CDPLAYER.EXE': ['WINMM.DLL','COMCTL32.DLL'],
    '控制面板.EXE': ['COMCTL32.DLL','SHELL32.DLL','ADVAPI32.DLL'],
    'Internet Explorer.EXE': ['WININET.DLL','URLMON.DLL','SHELL32.DLL','COMCTL32.DLL','OLE32.DLL','WSOCK32.DLL']
  };
  var BASE_DLLS = ['KERNEL32.DLL','USER32.DLL','GDI32.DLL'];

  function baseName(p){ return String(p == null ? '' : p).split('\\').pop(); }
  function importsFor(name){
    var n = baseName(name).toUpperCase();
    var extra = PROGRAM_DLLS[n] || [];
    var out = [], seen = {};
    var all = (n === 'COMMAND.COM') ? ['KERNEL32.DLL'] : BASE_DLLS.concat(extra);
    all.forEach(function(d){
      var k = d.toUpperCase();
      if(seen[k]) return;
      seen[k] = 1;
      out.push(d.toUpperCase());
    });
    return out;
  }

  /* ---------------- 三、构造 PE 映像 ---------------- */
  function buildPE(name, dlls){
    var buf = new Uint8Array(0x1200);
    var dv = new DataView(buf.buffer);
    function w8(o, v){ buf[o] = v & 255; }
    function w16(o, v){ dv.setUint16(o, v & 0xFFFF, true); }
    function w32(o, v){ dv.setUint32(o, v >>> 0, true); }
    function wstr(o, s){ for(var i = 0; i < s.length; i++) w8(o + i, s.charCodeAt(i) & 127); }

    /* DOS 头 + DOS 存根 */
    w8(0, 0x4D); w8(1, 0x5A);
    w16(2, 0x90); w16(4, 0x03);
    w16(8, 0x0004); w16(0x0A, 0x0000); w16(0x0C, 0xFFFF); w16(0x0E, 0x0000);
    w16(0x10, 0x00B8); w16(0x18, 0x0040); w32(0x3C, 0x80);
    wstr(0x4E, 'This program cannot be run in DOS mode.');

    /* PE 签名 + COFF 头 */
    w8(0x80, 0x50); w8(0x81, 0x45); w8(0x82, 0); w8(0x83, 0);
    var coff = 0x84;
    w16(coff, 0x014C);
    w16(coff + 2, 3);
    w32(coff + 4, 0x36000000 + (fnv32(name) & 0xFFFF));
    w32(coff + 8, 0); w32(coff + 12, 0);
    w16(coff + 16, 0x00E0);
    w16(coff + 18, 0x010F);

    /* 可选头 */
    var opt = coff + 20;
    w16(opt, 0x010B);
    w8(opt + 2, 6); w8(opt + 3, 0);
    w32(opt + 4, 0x400);
    w32(opt + 8, 0x200);
    w32(opt + 12, 0);
    w32(opt + 16, 0x1000);
    w32(opt + 20, 0x1000);
    w32(opt + 24, 0x2000);
    w32(opt + 28, 0x00400000);
    w32(opt + 32, 0x1000);
    w32(opt + 36, 0x200);
    w16(opt + 40, 4); w16(opt + 42, 0);
    w16(opt + 44, 0); w16(opt + 46, 0);
    w16(opt + 48, 4); w16(opt + 50, 0);
    w32(opt + 52, 0);
    w32(opt + 56, 0x4000);
    w32(opt + 60, 0x400);
    w32(opt + 64, 0);
    w16(opt + 68, 2);
    w16(opt + 70, 0);
    w32(opt + 72, 0x100000); w32(opt + 76, 0x1000);
    w32(opt + 80, 0x100000); w32(opt + 84, 0x1000);
    w32(opt + 88, 0);
    w32(opt + 92, 16);

    /* 节表 */
    var secTab = opt + 0xE0;
    function section(i, name8, vsize, rva, rawSize, rawPtr, chars){
      var o = secTab + i * 40;
      wstr(o, name8);
      w32(o + 8, vsize);
      w32(o + 12, rva);
      w32(o + 16, rawSize);
      w32(o + 20, rawPtr);
      w32(o + 36, chars);
    }
    section(0, '.text', 0x400, 0x1000, 0x400, 0x400, 0x60000020);
    section(1, '.idata', 0x800, 0x2000, 0x800, 0x800, 0xC0000040);
    section(2, '.rsrc', 0x200, 0x3000, 0x200, 0x1000, 0x40000040);

    /* .text 机器码填充（带哈希种子，每个程序不同） */
    var stub = [0x55, 0x8B, 0xEC, 0x83, 0xEC, 0x10, 0x53, 0x56, 0x57, 0x6A, 0x00, 0xE8];
    for(var i = 0; i < stub.length; i++) w8(0x400 + i, stub[i]);
    var seed = fnv32(name + '|text') || 1;
    for(var p = 0x400 + stub.length; p < 0x800; p++){
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      w8(p, (seed >>> 13) & 0xFF);
    }

    /* .idata：导入描述符 + DLL 名 + thunk + hint/name */
    var descRVA = 0x2000;
    /* .idata 的 RVA(0x2000) 对应文件偏移 0x800，换算必须用 0x1800 的差值 */
    function io(rva){ return rva - 0x1800; }
    var cur = descRVA + 20 * (dlls.length + 1);
    var nameRVAs = [];
    dlls.forEach(function(d){
      nameRVAs.push(cur);
      wstr(io(cur), d);
      cur += d.length + 1;
    });
    cur = (cur + 3) & ~3;
    var thunks = [];
    dlls.forEach(function(d){
      var fns = FUNCS[d.toUpperCase()] || ['DllMain'];
      thunks.push({ rva: cur, fns: fns, hints: [] });
      cur += (fns.length + 1) * 4;
    });
    cur = (cur + 1) & ~1;
    thunks.forEach(function(t){
      t.fns.forEach(function(fn){
        t.hints.push(cur);
        w16(io(cur), 0);
        wstr(io(cur) + 2, fn);
        cur += 2 + fn.length + 1;
        if(cur & 1) cur++;
      });
    });
    dlls.forEach(function(d, di){
      var t = thunks[di];
      var o = io(descRVA) + di * 20;
      w32(o, t.rva);
      w32(o + 4, 0);
      w32(o + 8, 0);
      w32(o + 12, nameRVAs[di]);
      w32(o + 16, t.rva);
      var to = io(t.rva);
      t.hints.forEach(function(hr, k){ w32(to + k * 4, hr); });
      w32(to + t.hints.length * 4, 0);
    });
    w32(opt + 96 + 8, descRVA);
    w32(opt + 96 + 12, cur - descRVA + 20);
    return buf;
  }

  /* ---------------- 四、解析 PE ---------------- */
  function parsePE(u8){
    if(!u8 || u8.length < 0x40) throw new Error('文件太小，不是有效的可执行文件');
    var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    function r16(o){ return dv.getUint16(o, true); }
    function r32(o){ return dv.getUint32(o, true); }
    if(u8[0] !== 0x4D || u8[1] !== 0x5A) throw new Error('缺少 MZ 头');
    var pe = r32(0x3C);
    if(pe + 24 > u8.length || u8[pe] !== 0x50 || u8[pe + 1] !== 0x45 || u8[pe + 2] || u8[pe + 3]) throw new Error('缺少 PE\\0\\0 签名');
    var coff = pe + 4;
    var machine = r16(coff), nsec = r16(coff + 2), stamp = r32(coff + 4);
    var optSize = r16(coff + 16), chars = r16(coff + 18);
    var opt = coff + 20;
    var magic = r16(opt);
    if(magic !== 0x10B && magic !== 0x20B) throw new Error('可选头 magic 不是 0x10B');
    var entry = r32(opt + 16), imageBase = r32(opt + 28);
    var sectAlign = r32(opt + 32), fileAlign = r32(opt + 36);
    var imgSize = r32(opt + 56), subsystem = r16(opt + 68), nrva = r32(opt + 92);
    var secTab = opt + optSize, secs = [];
    for(var i = 0; i < nsec; i++){
      var o = secTab + i * 40;
      if(o + 40 > u8.length) break;
      var nm = '';
      for(var k = 0; k < 8; k++){
        var c = u8[o + k];
        if(!c) break;
        nm += String.fromCharCode(c);
      }
      secs.push({ name: nm, vsize: r32(o + 8), rva: r32(o + 12), rawSize: r32(o + 16), rawPtr: r32(o + 20), chars: r32(o + 36) });
    }
    function rva2off(rva){
      for(var i2 = 0; i2 < secs.length; i2++){
        var s = secs[i2];
        if(rva >= s.rva && rva < s.rva + Math.max(s.vsize, s.rawSize)) return s.rawPtr + (rva - s.rva);
      }
      return -1;
    }
    var imports = [];
    var impRva = 0, impSize = 0;
    if(nrva > 1 && opt + 96 + 16 <= opt + optSize){
      impRva = r32(opt + 104);
      impSize = r32(opt + 108);
    }
    if(impRva){
      var off = rva2off(impRva);
      if(off >= 0){
        for(var d = 0; d < 64; d++){
          var dofs = off + d * 20;
          if(dofs + 20 > u8.length) break;
          var oft = r32(dofs), nameRva = r32(dofs + 12), ft = r32(dofs + 16);
          if(!oft && !nameRva && !ft) break;
          var no = rva2off(nameRva), dll = '';
          if(no >= 0){ for(var q = no; q < u8.length && u8[q]; q++) dll += String.fromCharCode(u8[q]); }
          var fns = [], tRva = oft || ft, to = rva2off(tRva);
          if(to >= 0){
            for(var t = 0; t < 256; t++){
              var hv = r32(to + t * 4);
              if(!hv) break;
              if(hv & 0x80000000){ fns.push('#' + (hv & 0xFFFF)); continue; }
              var ho = rva2off(hv);
              if(ho < 0) break;
              var fn = '';
              for(var z = ho + 2; z < u8.length && u8[z]; z++) fn += String.fromCharCode(u8[z]);
              fns.push(fn);
            }
          }
          imports.push({ dll: dll, fns: fns });
        }
      }
    }
    return {
      machine: machine, sections: secs, timestamp: stamp, characteristics: chars,
      magic: magic, entry: entry, imageBase: imageBase, sectAlign: sectAlign,
      fileAlign: fileAlign, imageSize: imgSize, subsystem: subsystem,
      imports: imports, size: u8.length
    };
  }

  /* ---------------- 五、程序映像来源 ---------------- */
  var imgCache = Object.create(null);
  function imageFor(node, path){
    var name = node && node.name ? node.name : baseName(path);
    if(node && node.hexbin){
      var key0 = 'h|' + path + '|' + node.hexbin.length;
      if(!imgCache[key0]) imgCache[key0] = hexToBytes(node.hexbin);
      return imgCache[key0];
    }
    var key = 'b|' + name + '|' + importsFor(name).join(',');
    if(!imgCache[key]) imgCache[key] = buildPE(name, importsFor(name));
    return imgCache[key];
  }
  function invalidate(path, name){
    Object.keys(imgCache).forEach(function(k){
      if(k.indexOf('|' + (name || '')) >= 0 || k.indexOf('|' + path + '|') >= 0) delete imgCache[k];
    });
  }

  /* ---------------- 六、DLL 装载与依赖检查 ---------------- */
  var DLL_DIRS = ['C:\\WINDOWS\\系统', 'C:\\WINDOWS\\SYSTEM32', 'C:\\WINDOWS\\SYSTEM', 'C:\\WINDOWS'];
  function findDll(name){
    for(var i = 0; i < DLL_DIRS.length; i++){
      var p = DLL_DIRS[i] + '\\' + name;
      var n = null;
      try{ n = getNode(p); }catch(e){ n = null; }
      if(n) return { path: p, node: n };
      /* 大小写不敏感查找 */
      try{
        var dir = window.__fs && window.__fs.resolve(DLL_DIRS[i]);
        if(dir && dir.children){
          for(var j = 0; j < dir.children.length; j++){
            if(String(dir.children[j].name).toUpperCase() === name.toUpperCase()){
              return { path: DLL_DIRS[i] + '\\' + dir.children[j].name, node: dir.children[j] };
            }
          }
        }
      }catch(e){}
    }
    return null;
  }
  if(!window.__sys) window.__sys = {};
  if(!window.__sys.dllBase) window.__sys.dllBase = {};

  function dllState(name){
    var hit = findDll(name);
    if(!hit) return { dll: name, state: 'missing' };
    var n = hit.node, c = n.content;
    /* 系统 DLL 在模拟文件系统里是二进制占位（content 为空），存在即视为可装载；
       只有被改写/截断（内容哈希与基线不符）才判为损坏。
       基线按“实际装到的路径”记录，同名 DLL 的另一份拷贝不影响。 */
    if(c === undefined || c === null) c = '';
    var content = String(c);
    var key = hit.path.toUpperCase();
    var h = (typeof sysHash === 'function') ? sysHash(content.length + '|' + content.slice(0, 96)) : String(content.length);
    var base = window.__sys.dllBase[key];
    if(!base){
      window.__sys.dllBase[key] = h;
      if(window.__saveSys) window.__saveSys();
      return { dll: name, state: 'ok', path: hit.path, hash: h };
    }
    if(base !== h) return { dll: name, state: 'corrupt', path: hit.path, hash: h, want: base };
    return { dll: name, state: 'ok', path: hit.path, hash: h };
  }
  function seedDllBase(){
    var names = {};
    Object.keys(PROGRAM_DLLS).forEach(function(k){ (PROGRAM_DLLS[k] || []).forEach(function(d){ names[d.toUpperCase()] = 1; }); });
    BASE_DLLS.forEach(function(d){ names[d.toUpperCase()] = 1; });
    Object.keys(names).forEach(function(n){ dllState(n); });
    if(window.__saveSys) window.__saveSys();
  }
  setTimeout(function(){ try{ seedDllBase(); }catch(e){} }, 2600);

  /* ---------------- 七、程序启动检查 ---------------- */
  function checkProgram(path, node){
    var name = node && node.name ? node.name : baseName(path);
    var content = String((node && node.content) || '');
    var pe = null;
    if(content.indexOf('__w98exe') >= 0){
      /* 内置编译器生成的 EXE：隐式依赖 CRT */
      pe = { kind: 'compiled', imports: [{ dll: 'KERNEL32.DLL', fns: ['GetCommandLineA'] }, { dll: 'MSVCRT.DLL', fns: ['printf'] }], entry: 0x1000, size: content.length };
    } else {
      var bytes;
      try{
        /* 装载器只认十六进制：先把文件字节转成十六进制串，再由十六进制串解析回字节 */
        var hex = node && node.hexbin ? String(node.hexbin) : bytesToHex(imageFor(node, path));
        bytes = hexToBytes(hex);
      }
      catch(e){ return { ok: false, code: 'badimage', message: e.message }; }
      try{ pe = parsePE(bytes); }
      catch(e){ return { ok: false, code: 'badexe', message: e.message }; }
      pe.kind = 'pe';
      pe.hex = true;
    }
    var deps = [], bad = [];
    (pe.imports || []).forEach(function(imp){
      var st = dllState(imp.dll);
      deps.push({ dll: imp.dll, fns: imp.fns || [], state: st.state, path: st.path || '' });
      if(st.state !== 'ok') bad.push({ dll: imp.dll, state: st.state, path: st.path || '' });
    });
    return { ok: bad.length === 0, code: bad.length ? 'deps' : 'ok', pe: pe, deps: deps, bad: bad };
  }

  function showLoaderError(path, node, res){
    var nm = node && node.name ? node.name : baseName(path);
    try{ if(window.sndError) sndError(); }catch(e){}
    if(res.code === 'badexe' || res.code === 'badimage'){
      msgBox('装载器',
        '无法启动程序。\r\n\r\n' + path + '\r\n\r\n' +
        '这个文件不是有效的 Win32 应用程序（' + (res.message || 'PE 头校验失败') + '）。\r\n' +
        '映像头中找不到 MZ/PE 签名，装载器拒绝把它映射进内存。', 'error');
      __log('装载器', 'PE 解析失败：' + path + '（' + (res.message || '') + '）');
      return;
    }
    var lines = res.bad.map(function(b){
      if(b.state === 'missing') return '无法找到所需的 DLL 文件：' + b.dll;
      if(b.state === 'empty') return 'DLL 文件为空，已损坏：' + b.dll;
      return 'DLL 文件的映像校验和不匹配，已损坏：' + b.dll;
    });
    msgBox('装载器',
      lines.join('\r\n') + '\r\n\r\n' +
      '程序：' + nm + '\r\n' +
      '路径：' + path + '\r\n\r\n' +
      '请恢复 C:\\WINDOWS\\系统 下的系统文件后重试。', 'error');
    __log('装载器', '依赖缺失，拒绝启动 ' + nm + '：' + res.bad.map(function(b){ return b.dll; }).join('、'));
  }

  /* ---------------- 八、VK 内核 1.2：模块装载器 ---------------- */
  var VK = window.VK;
  if(VK){
    VK.version = '1.2.1998';
    VK.build = '4.10.1998.1217';
    VK.loader = {
      modules: [],
      order: [],
      loads: 0,
      fails: 0,
      refcount: function(dll){
        var c = 0;
        VK.loader.modules.forEach(function(m){
          if((m.deps || []).indexOf(dll) >= 0) c++;
        });
        return c;
      },
      loadProgram: function(path, pe, pid){
        var mod = {
          name: baseName(path),
          path: path,
          pid: pid || 0,
          entry: pe && pe.entry != null ? pe.entry : 0,
          imageBase: pe && pe.imageBase ? pe.imageBase : 0x00400000,
          size: pe && pe.size ? pe.size : 0,
          deps: (pe && pe.imports ? pe.imports : []).map(function(i){ return String(i.dll).toUpperCase(); }),
          t: Date.now()
        };
        VK.loader.modules.push(mod);
        VK.loader.order.push(mod.name);
        if(VK.loader.modules.length > 200) VK.loader.modules.shift();
        VK.loader.loads++;
        VK.log('loader', '映射映像 ' + mod.name + ' → 基址 0x' + mod.imageBase.toString(16).toUpperCase() +
          '，导入 ' + mod.deps.length + ' 个 DLL');
        if(VK.syscall) VK.syscall('loader.load', { path: path, deps: mod.deps.length, entry: mod.entry });
        return mod;
      }
    };
    if(VK.registerSyscall){
      VK.registerSyscall('loader.load', function(a){ return { ok: true, path: a && a.path }; });
      VK.registerSyscall('loader.getproc', function(a){ return { ok: true, proc: a && a.proc }; });
      VK.registerSyscall('mem.commit', function(a){ return { ok: true, addr: a && a.addr }; });
    }
    /* 键盘中断真实计数 */
    try{
      document.addEventListener('keydown', function(){
        for(var i = 0; i < VK.irq.vectors.length; i++) if(VK.irq.vectors[i].n === 1) VK.irq.vectors[i].count++;
      }, true);
    }catch(e){}
    /* 内核转储 */
    VK.dump = function(reason){
      var dir = 'C:\\WINDOWS\\MINIDUMP';
      try{ if(typeof ensureDir === 'function') ensureDir(dir); }catch(e){}
      var t = new Date();
      var name = 'MINI' + ('0' + (t.getMonth() + 1)).slice(-2) + ('0' + t.getDate()).slice(-2) + '-' +
        ('0' + t.getHours()).slice(-2) + ('0' + t.getMinutes()).slice(-2) + '.DMP';
      var bytes = new Uint8Array(512);
      bytes[0] = 0x50; bytes[1] = 0x41; bytes[2] = 0x47; bytes[3] = 0x45;   /* PAGE */
      bytes[4] = 0x44; bytes[5] = 0x4D; bytes[6] = 0x50; bytes[7] = 0x00;   /* DMP\0 */
      var seed = fnv32(String(reason || 'panic'));
      for(var i = 8; i < bytes.length; i++){
        seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
        bytes[i] = (seed >>> 11) & 0xFF;
      }
      var hex = bytesToHex(bytes);
      try{
        if(typeof ensureFile === 'function') ensureFile(dir + '\\' + name, hex, 'sysinfo');
        if(window.__saveSys) window.__saveSys();
      }catch(e){}
      VK.log('dump', '写入崩溃转储 ' + name + '（' + (reason || '未知原因') + '）');
      return name;
    };
  }

  /* 已知程序名 → 真正的窗口函数（英文文件名与中文文件名都映射） */
  var APP_LAUNCH = {
    'NOTEPAD': 'openNotepad', '记事本': 'openNotepad',
    'CALC': 'openCalc', '计算器': 'openCalc',
    'MSPAINT': 'openPaint', '画图': 'openPaint',
    'WORDPAD': 'openWordpad', '写字板': 'openWordpad',
    'WINMINE': 'openMinesweeper', '扫雷': 'openMinesweeper',
    'SOL': 'openSolitaire', '纸牌': 'openSolitaire',
    'FREECELL': 'openFreeCell', '空当接龙': 'openFreeCell',
    'IEXPLORE': 'openIE', 'Internet Explorer': 'openIE',
    'MSIMN': 'openOutlook',
    'REGEDIT': 'openRegedit', '注册表编辑器': 'openRegedit',
    'CONTROL': 'openControlPanel', '控制面板': 'openControlPanel',
    'EXPLORER': 'openExplorer', '资源管理器': 'openExplorer',
    'SFC': null, 'CHAR MAP': null,
    '字符映射表': 'openCharMap', 'CHARMAP': 'openCharMap',
    '时钟': 'openClock', 'CLOCK': 'openClock',
    '日历': 'openCalendar', 'CAL': 'openCalendar',
    'DOS': 'openDOS', 'COMMAND': 'openDOS',
    '系统信息': 'openSysInfo', 'MSINFO32': 'openSysInfo',
    'CDPLAYER': 'openMedia', 'MPLAYER': 'openMedia'
  };

  /* 若该 EXE 是已知程序，直接打开它的窗口；返回 true 表示已处理 */
  function openKnownProgram(node, path){
    var nm = String(node.name || '').replace(/\.[^.]+$/, '');
    if(String(node.content || '').indexOf('TOOL:') === 0) return false;  /* 让 __launch 走 TOOL 映射 */
    if(node.prog) return false;
    var fn = APP_LAUNCH[nm.toUpperCase()] || APP_LAUNCH[nm];
    if(!fn || typeof window[fn] !== 'function') return false;
    try{
      var c = String(node.content || '');
      if(fn === 'openNotepad' || fn === 'openWordpad'){ window[fn](node.name, c, path); return true; }
      if(fn === 'openMedia'){ window[fn](path); return true; }
      window[fn]();
      return true;
    }catch(e){ return false; }
  }

  /* ---------------- 九、启动入口包装 ---------------- */
  var busyFlag = false;
  function gate(path, node){
    if(!node || busyFlag) return true;
    var nm = String(node.name || '').toUpperCase();
    if(!/\.(EXE|COM)$/.test(nm)) return true;
    busyFlag = true;
    var res;
    try{ res = checkProgram(path, node); }
    finally{ busyFlag = false; }
    if(res.ok){
      try{
        var pe = res.pe || {};
        var proc = null;
        if(VK && VK.spawn){
          proc = VK.spawn(node.name, { path: path, mem: 524288 + Math.floor(Math.random() * 524288) });
        }
        if(VK && VK.loader) VK.loader.loadProgram(path, pe, proc ? proc.pid : 0);
      }catch(e){}
      return true;
    }
    if(VK && VK.loader) VK.loader.fails++;
    showLoaderError(path, node, res);
    return false;
  }

  function installGates(){
    if(W.__launch && !W.__launch.__peGated){
      var oldLaunch = W.__launch;
      var gated = function(path, fallbackKey){
        var node = null;
        try{ node = getNode(path); }catch(e){ node = null; }
        if(node && !gate(path, node)) return false;
        if(node && openKnownProgram(node, path)) return true;
        return oldLaunch.apply(this, arguments);
      };
      gated.__peGated = true;
      W.__launch = gated;
    }
    if(W.openFileNode && !W.openFileNode.__peGated){
      var oldOpen = W.openFileNode;
      var wrapped = function(node, path){
        if(node && node.type !== 'dir' && path){
          var p = String(path);
          if(/\.(EXE|COM)$/i.test(String(node.name || '')) && !gate(p, node)) return null;
          if(openKnownProgram(node, p)) return null;
        }
        return oldOpen.apply(this, arguments);
      };
      wrapped.__peGated = true;
      W.openFileNode = wrapped;
      try{ openFileNode = wrapped; }catch(e){}
    }
  }
  setTimeout(installGates, 0);
  setTimeout(installGates, 500);
  setTimeout(installGates, 2500);

  /* ---------------- 十、十六进制编辑器 ---------------- */
  function hexDump(u8, start, rows){
    var lines = [];
    start = Math.max(0, Math.min(start, Math.max(0, u8.length - 1)));
    for(var o = start; o < Math.min(u8.length, start + rows * 16); o += 16){
      var hex = [], asc = '';
      for(var j = 0; j < 16; j++){
        if(o + j < u8.length){
          var b = u8[o + j];
          hex.push(hex2(b));
          asc += (b >= 32 && b < 127) ? String.fromCharCode(b) : '.';
        } else { hex.push('  '); asc += ' '; }
      }
      lines.push(('0000000' + o.toString(16).toUpperCase()).slice(-8) + '  ' +
        hex.slice(0, 8).join(' ') + '  ' + hex.slice(8).join(' ') + '   ' + asc);
    }
    return lines.join('\n');
  }

  function openHexEditor(path, node){
    node = node || getNode(path);
    if(!node || node.type === 'dir'){ msgBox('十六进制编辑器', '请选择一个文件。', 'warn'); return null; }
    var isExe = /\.(EXE|COM|DLL|VXD|SYS)$/i.test(String(node.name));
    var bytes = node.hexbin ? hexToBytes(node.hexbin) : (isExe ? imageFor(node, path) : encodeText(node.content || ''));
    var w = 680, h = 470, p = centerRect(w, h);
    var rec = createWindow({ title: (node.name || '文件') + ' - 十六进制编辑器', icon: 'api', w: w, h: h, x: p.x, y: p.y });
    var c = el('div', 'content'); rec.body.appendChild(c);
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:4px;align-items:center;padding:2px;';
    var offInp = document.createElement('input'); offInp.className = 'fld'; offInp.style.width = '86px'; offInp.value = '0';
    bar.appendChild(el('span', '', '偏移：')); bar.appendChild(offInp);
    bar.appendChild(button('转到', function(){ render(parseInt(offInp.value, 16) || 0); }, 54));
    var sz = el('span', '', ''); sz.style.marginLeft = 'auto'; bar.appendChild(sz);
    c.appendChild(bar);

    var pre = el('pre');
    pre.style.cssText = 'flex:1;margin:0;overflow:auto;background:#fff;border:2px inset #fff;padding:5px;' +
      'font-family:Fixedsys,Terminal,"宋体",monospace;font-size:13px;line-height:1.25;white-space:pre;';
    c.appendChild(pre);

    var edit = el('div');
    edit.style.cssText = 'display:flex;gap:4px;align-items:center;padding:3px 0;';
    var atInp = document.createElement('input'); atInp.className = 'fld'; atInp.style.width = '86px'; atInp.placeholder = '偏移';
    var byteInp = document.createElement('input'); byteInp.className = 'fld'; byteInp.style.flex = '1'; byteInp.placeholder = '要写入的字节，例如 4D 5A 90';
    edit.appendChild(el('span', '', '写入：')); edit.appendChild(atInp); edit.appendChild(byteInp);
    edit.appendChild(button('写入', function(){
      var at = parseInt(atInp.value, 16);
      if(isNaN(at) || at < 0 || at >= bytes.length){ msgBox('十六进制编辑器', '偏移超出文件范围。', 'warn'); return; }
      var nb = hexToBytes(byteInp.value);
      for(var i = 0; i < nb.length && at + i < bytes.length; i++) bytes[at + i] = nb[i];
      render(at);
      sndDing();
    }, 58));
    c.appendChild(edit);

    var foot = el('div');
    foot.style.cssText = 'display:flex;gap:4px;justify-content:flex-end;padding-top:3px;';
    foot.appendChild(button('保存到文件', function(){
      if(isExe){
        node.hexbin = bytesToHex(bytes);
      } else {
        node.content = decodeText(bytes);
      }
      node.size = (node.hexbin ? Math.round(node.hexbin.length / 2) : (node.content || '').length) + ' 字节';
      invalidate(path, node.name);
      if(window.__saveSys) window.__saveSys();
      if(window.__snapFS) window.__snapFS();
      __log('系统', '十六进制编辑器写入 ' + path + '（' + bytes.length + ' 字节）');
      sndDing();
    }, 96));
    foot.appendChild(button('重新载入', function(){
      bytes = node.hexbin ? hexToBytes(node.hexbin) : (isExe ? imageFor(node, path) : encodeText(node.content || ''));
      render(0);
    }, 80));
    foot.appendChild(button('关闭', function(){ closeWindow(rec); }, 64));
    c.appendChild(foot);

    function render(start){
      offInp.value = (start >>> 0).toString(16).toUpperCase();
      pre.textContent = hexDump(bytes, start, 512);
      sz.textContent = '共 ' + bytes.length + ' 字节　' + (node.hexbin ? '二进制已修改' : '');
      pre.scrollTop = 0;
    }
    render(0);
    return rec;
  }

  /* ---------------- 十一、依赖查看器 ---------------- */
  function scanPrograms(){
    var out = [];
    function walk(path, depth){
      if(out.length > 240 || depth > 4) return;
      var n = null;
      try{ n = getNode(path); }catch(e){ n = null; }
      if(!n || !n.children) return;
      n.children.forEach(function(ch){
        var p = path + '\\' + ch.name;
        if(ch.type === 'dir') walk(p, depth + 1);
        else if(/\.(EXE|COM)$/i.test(ch.name)) out.push(p);
      });
    }
    walk('C:\\Program Files', 0);
    walk('C:\\WINDOWS', 0);
    return out;
  }

  function openDependencyWalker(path){
    var w = 760, h = 480, p = centerRect(w, h);
    var rec = createWindow({ title: '依赖查看器 - 程序装载分析', icon: 'api', w: w, h: h, x: p.x, y: p.y });
    var c = el('div', 'content'); rec.body.appendChild(c);
    c.style.flexDirection = 'row'; c.style.gap = '4px';

    var left = el('div');
    left.style.cssText = 'width:250px;background:#fff;border:2px inset #fff;overflow:auto;';
    c.appendChild(left);
    var right = el('div');
    right.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;padding:6px;' +
      'font-family:Fixedsys,Terminal,"宋体",monospace;font-size:12px;white-space:pre;';
    c.appendChild(right);

    var list = scanPrograms();
    var cur = null;
    list.forEach(function(f){
      var row = el('div', '', f.replace('C:\\Program Files\\', '').replace('C:\\WINDOWS\\', '[WIN]\\'));
      row.style.cssText = 'padding:2px 5px;cursor:default;border-bottom:1px solid #f0f0f0;';
      row.onmouseenter = function(){ if(cur !== row) row.style.background = '#e8e8ff'; };
      row.onmouseleave = function(){ if(cur !== row) row.style.background = ''; };
      row.onclick = function(){
        if(cur) cur.style.background = '';
        cur = row; row.style.background = '#000080'; row.style.color = '#fff';
        show(f);
      };
      left.appendChild(row);
    });
    if(!list.length) left.textContent = '（没有可分析的程序）';

    function show(f){
      var node = getNode(f);
      var res = node ? checkProgram(f, node) : { ok: false, code: 'missing' };
      var out = [];
      out.push('映像：' + f);
      if(!node){ out.push('状态：文件不存在'); right.textContent = out.join('\n'); return; }
      if(res.code === 'badexe' || res.code === 'badimage'){
        out.push('状态：不是有效的 Win32 应用程序');
        out.push('原因：' + res.message);
        right.textContent = out.join('\n');
        return;
      }
      var pe = res.pe;
      out.push('字节数：' + (pe.size || 0) + '（十六进制映像 ' + Math.round((pe.size || 0) / 2) + ' 个 hex 字符）');
      out.push('machine     : 0x' + ('0000' + pe.machine.toString(16).toUpperCase()).slice(-4) + ' (i386)');
      out.push('imageBase   : 0x' + pe.imageBase.toString(16).toUpperCase());
      out.push('entryPoint  : 0x' + pe.entry.toString(16).toUpperCase());
      out.push('subsystem   : ' + (pe.subsystem === 2 ? 'Windows GUI' : 'Windows CUI'));
      if(pe.sections && pe.sections.length){
        out.push('');
        out.push('节表：');
        pe.sections.forEach(function(s){
          out.push('  ' + s.name + '   RVA 0x' + s.rva.toString(16).toUpperCase() +
            '   大小 0x' + s.rawSize.toString(16).toUpperCase() + '   ' + (s.chars & 0x20000000 ? '可执行' : '数据'));
        });
      }
      out.push('');
      out.push('导入表：');
      (res.deps || []).forEach(function(d){
        var mark = d.state === 'ok' ? '[正常]' : (d.state === 'missing' ? '[缺失]' : '[损坏]');
        out.push('  ' + mark + ' ' + d.dll + '   ' + (d.fns || []).slice(0, 6).join(', ') + ((d.fns || []).length > 6 ? ' …' : ''));
        if(d.path) out.push('          → ' + d.path);
      });
      out.push('');
      out.push(res.ok ? '结论：依赖完整，装载器允许启动。' : '结论：依赖不完整，装载器会拒绝启动。');
      right.textContent = out.join('\n');
    }
    if(list.length) show(list[0]);
    return rec;
  }

  /* ---------------- 十二、装载器监视器 ---------------- */
  function openLoaderMonitor(){
    var w = 720, h = 460, p = centerRect(w, h);
    var rec = createWindow({ title: '装载器监视器', icon: 'monitor', w: w, h: h, x: p.x, y: p.y });
    var c = el('div', 'content'); rec.body.appendChild(c);
    var head = el('div', ''); head.style.cssText = 'background:#fff;border:1px solid #808080;padding:3px 6px;font-size:11px;';
    c.appendChild(head);
    var pre = el('pre');
    pre.style.cssText = 'flex:1;margin:3px 0 0 0;overflow:auto;background:#fff;border:2px inset #fff;padding:5px;' +
      'font-family:Fixedsys,Terminal,"宋体",monospace;font-size:12px;white-space:pre;';
    c.appendChild(pre);
    var foot = el('div'); foot.style.cssText = 'display:flex;gap:4px;justify-content:flex-end;';
    foot.appendChild(button('刷新', function(){ render(); }, 64));
    foot.appendChild(button('关闭', function(){ closeWindow(rec); }, 64));
    c.appendChild(foot);

    function render(){
      var L = (VK && VK.loader) ? VK.loader : { modules: [], order: [], loads: 0, fails: 0 };
      head.textContent = 'VK ' + (VK ? VK.version : '?') + '　映像装载 ' + L.loads + ' 次，失败 ' + L.fails +
        ' 次，当前模块 ' + L.modules.length + ' 个';
      var out = [];
      out.push('序号  PID    基址        大小     模块                 依赖');
      out.push('────  ─────  ──────────  ───────  ───────────────────  ────────────────');
      L.modules.slice().reverse().forEach(function(m, i){
        out.push(('   ' + (i + 1)).slice(-4) + '  ' + ('     ' + (m.pid || 0)).slice(-5) + '  0x' +
          ('00000000' + (m.imageBase >>> 0).toString(16).toUpperCase()).slice(-8) + '  ' +
          ('       ' + (m.size || 0)).slice(-7) + '  ' +
          (m.name + '                    ').slice(0, 20) + '  ' +
          (m.deps.join(',') + '                              ').slice(0, 40));
      });
      if(!L.modules.length) out.push('（还没有装载任何程序映像，双击一个 EXE 试试）');
      out.push('');
      out.push('DLL 引用计数：');
      var names = {};
      L.modules.forEach(function(m){ (m.deps || []).forEach(function(d){ names[d] = (names[d] || 0) + 1; }); });
      Object.keys(names).forEach(function(k){ out.push('  ' + (k + '                    ').slice(0, 22) + names[k]); });
      pre.textContent = out.join('\n');
    }
    render();
    return rec;
  }

  /* ---------------- 十三、内核转储查看器 ---------------- */
  function openDumpViewer(){
    var w = 700, h = 440, p = centerRect(w, h);
    var rec = createWindow({ title: '内核转储查看器', icon: 'sysinfo', w: w, h: h, x: p.x, y: p.y });
    var c = el('div', 'content'); rec.body.appendChild(c);
    var list = el('div');
    list.style.cssText = 'height:110px;background:#fff;border:2px inset #fff;overflow:auto;';
    c.appendChild(list);
    var pre = el('pre');
    pre.className = 'dmpview';
    pre.style.cssText = 'flex:1;margin:4px 0 0 0;overflow:auto;background:#fff;border:2px inset #fff;padding:5px;' +
      'font-family:Fixedsys,Terminal,"宋体",monospace;font-size:12px;white-space:pre;';
    c.appendChild(pre);

    function refresh(){
      list.innerHTML = '';
      var d = null;
      try{ d = getNode('C:\\WINDOWS\\MINIDUMP'); }catch(e){}
      if(!d || !d.children || !d.children.length){ list.textContent = '（还没有转储文件。发生蓝屏时会写入 C:\\WINDOWS\\MINIDUMP）'; return; }
      d.children.forEach(function(f){
        var row = el('div', '', f.name + '　' + (f.size || ''));
        row.style.cssText = 'padding:2px 5px;border-bottom:1px solid #f0f0f0;cursor:default;';
        row.onclick = function(){
          var bytes = hexToBytes(f.content || '');
          pre.textContent = '转储文件：C:\\WINDOWS\\MINIDUMP\\' + f.name + '\n' +
            '字节数：' + bytes.length + '\n\n' + hexDump(bytes, 0, 200) +
            '\n\n前 4 字节：' + bytesToHex(bytes.slice(0, 4), ' ') + '  (PAGE)';
        };
        list.appendChild(row);
      });
    }
    refresh();
    return rec;
  }

  /* ---------------- 十四、字体（点阵/矢量）切换 ---------------- */
  function openFontOptions(){
    var w = 520, h = 380, p = centerRect(w, h);
    var rec = createWindow({ title: '字体渲染设置', icon: 'settings', w: w, h: h, x: p.x, y: p.y });
    var c = el('div', 'content'); rec.body.appendChild(c);
    var info = el('div');
    info.innerHTML = '<div style="line-height:1.8">' +
      '<b>当前：传统点阵字体</b>（MS Sans Serif 位图 / Fixedsys 终端 / 宋体栅格）<br>' +
      'Windows 98 的界面本身没有字形平滑，用了矢量字体就会失真。<br><br>' +
      '点阵字体：字符边缘硬，屏幕上不出现灰阶抗锯齿，最接近 98 的观感。<br>' +
      '矢量字体：系统默认的现代渲染方式，会明显不像 98。</div>';
    c.appendChild(info);

    var sample = el('div');
    sample.style.cssText = 'margin:10px 0;padding:8px;background:#fff;border:2px inset #fff;line-height:1.7;';
    sample.innerHTML = '<div style="font-family:\'MS Sans Serif\',\'Microsoft Sans Serif\',sans-serif;font-size:12px">' +
      'MS Sans Serif 8pt — The quick brown fox jumps over the lazy dog 0123456789</div>' +
      '<div style="font-family:Fixedsys,Terminal,monospace;font-size:16px">Fixedsys — C:\\WINDOWS&gt;dir /w</div>' +
      '<div style="font-family:\'宋体\',SimSun,sans-serif;font-size:12px">宋体 12px — 现在可以安全地关闭计算机了。</div>';
    c.appendChild(sample);

    var row = el('div'); row.style.cssText = 'display:flex;gap:6px;';
    row.appendChild(button('使用点阵字体', function(){
      document.body.classList.remove('vecfonts');
      try{ localStorage.setItem('w98.fonts', 'bitmap'); }catch(e){}
      sndDing();
    }, 110));
    row.appendChild(button('使用矢量字体', function(){
      document.body.classList.add('vecfonts');
      try{ localStorage.setItem('w98.fonts', 'vector'); }catch(e){}
      sndDing();
    }, 110));
    c.appendChild(row);
    var foot = el('div'); foot.style.cssText = 'display:flex;justify-content:flex-end;margin-top:auto;';
    foot.appendChild(button('关闭', function(){ closeWindow(rec); }, 64));
    c.appendChild(foot);
    return rec;
  }

  /* ---------------- 十五、挂到开始菜单 / 调试入口 ---------------- */
  function addMenuEntries(){
    try{
      var arr = window.START_ITEMS;
      if(!arr) return;
      var target = null;
      for(var i = 0; i < arr.length; i++){
        if(arr[i].label === '程序' && arr[i].sub){
          for(var j = 0; j < arr[i].sub.length; j++) if(arr[i].sub[j].label === '系统工具') target = arr[i].sub[j];
        }
      }
      if(!target) return;
      target.sub = target.sub || [];
      function has(label){ return target.sub.some(function(s){ return s && s.label === label; }); }
      if(!has('依赖查看器')) target.sub.push({ label: '依赖查看器', icon: 'api', action: function(){ openDependencyWalker(); } });
      if(!has('装载器监视器')) target.sub.push({ label: '装载器监视器', icon: 'monitor', action: openLoaderMonitor });
      if(!has('内核转储查看器')) target.sub.push({ label: '内核转储查看器', icon: 'sysinfo', action: openDumpViewer });
      if(!has('十六进制编辑器')) target.sub.push({ label: '十六进制编辑器', icon: 'api', action: function(){
        var n = getNode('C:\\WINDOWS\\系统\\KERNEL32.DLL');
        openHexEditor('C:\\WINDOWS\\系统\\KERNEL32.DLL', n);
      }});
      if(!has('启动选项（DOS 菜单）')) target.sub.push({ label: '启动选项（DOS 菜单）', icon: 'shutdown', action: function(){
        if(window.__restartToMenu) window.__restartToMenu();
      }});
      if(!has('字体渲染设置')) target.sub.push({ label: '字体渲染设置', icon: 'settings', action: openFontOptions });
      if(window.buildStartMenu) buildStartMenu();
    }catch(e){}
  }
  setTimeout(addMenuEntries, 2600);
  setTimeout(addMenuEntries, 5200);

  /* .DMP 后缀关联 */
  try{
    if(typeof V8_EXT !== 'undefined'){
      V8_EXT.dmp = { i: 'sysinfo', k: 'system' };
      V8_EXT.mini = { i: 'sysinfo', k: 'system' };
    }
  }catch(e){}

  W.__PE = {
    fnv32: fnv32,
    build: buildPE,
    parse: parsePE,
    imageFor: imageFor,
    importsFor: importsFor,
    check: checkProgram,
    gate: gate,
    dllState: dllState,
    hexDump: hexDump,
    hexToBytes: hexToBytes,
    bytesToHex: bytesToHex,
    openHex: openHexEditor,
    openWalker: openDependencyWalker,
    openLoaderMonitor: openLoaderMonitor,
    openDumpViewer: openDumpViewer,
    openFontOptions: openFontOptions
  };
  if(window.__ui){
    window.__ui.pecheck = checkProgram;
    window.__ui.pehex = openHexEditor;
    window.__ui.depends = openDependencyWalker;
    window.__ui.loader = openLoaderMonitor;
  } else {
    setTimeout(function(){
      if(!window.__ui) return;
      window.__ui.pecheck = checkProgram;
      window.__ui.pehex = openHexEditor;
      window.__ui.depends = openDependencyWalker;
      window.__ui.loader = openLoaderMonitor;
    }, 400);
  }
})();
