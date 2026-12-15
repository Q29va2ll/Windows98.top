/* ============================================================
   Windows 98 模拟系统 · 第九模块
   1. VK 虚拟内核：进程表 / 4KB 分页内存 / 系统调用 / 设备 / 调度
   2. JScript 宿主：真实浏览器 JS 引擎 + WScript / FSO / Shell
   3. WSF 宿主：解析 <script language="..."> 并执行
   4. Python 子集解释器：print / 变量 / if / for / while / def / 列表
   5. 内核监视器：进程、内存、系统调用、设备、日志
   ============================================================ */
(function(){
  'use strict';

  /* ---------------- 一、VK 虚拟内核 ---------------- */
  var VK = window.VK = {
    version: '1.1.1998',
    bootTime: Date.now(),
    ticks: 0,
    nextPid: 100,
    processes: [],
    history: [],
    mem: { total: 64 * 1024 * 1024, used: 0, pages: [] },
    syscounts: {},
    devices: [
      { name: 'VK-ATX 主板', type: 'bus', irq: 0, state: 'ok' },
      { name: 'Intel 82430TX 芯片组', type: 'chipset', irq: 0, state: 'ok' },
      { name: 'PS/2 键盘控制器', type: 'input', irq: 1, state: 'ok' },
      { name: 'PS/2 鼠标控制器', type: 'input', irq: 12, state: 'ok' },
      { name: '标准 VGA 显示适配器', type: 'display', irq: 10, state: 'ok' },
      { name: 'Creative Sound Blaster 16', type: 'audio', irq: 5, state: 'ok' },
      { name: 'IDE 主控制器', type: 'storage', irq: 14, state: 'ok' },
      { name: 'NE2000 兼容网卡', type: 'network', irq: 9, state: 'ok' }
    ],
    logs: [],
    callLog: []
  };

  /* ---- 高级内核：中断控制器 / 调度器 / 句柄对象 / 页表 ---- */
  VK.irq = {
    controller: 'Intel 8259A 双片级联',
    mask: 0xFFF8,
    vectors: [
      { n: 0, name: '系统时钟', handler: 'VK.Timer', count: 0 },
      { n: 1, name: '键盘', handler: 'VK.Keyboard', count: 0 },
      { n: 3, name: '串口 COM2', handler: 'VK.Serial2', count: 0 },
      { n: 4, name: '串口 COM1', handler: 'VK.Serial1', count: 0 },
      { n: 5, name: '声卡 SB16', handler: 'VK.SB16', count: 0 },
      { n: 6, name: '软盘控制器', handler: 'VK.Floppy', count: 0 },
      { n: 7, name: '并口 LPT1', handler: 'VK.LPT1', count: 0 },
      { n: 8, name: 'CMOS 实时时钟', handler: 'VK.RTC', count: 0 },
      { n: 9, name: 'NE2000 网卡', handler: 'VK.NE2000', count: 0 },
      { n: 10, name: 'VGA 显示', handler: 'VK.VGA', count: 0 },
      { n: 12, name: 'PS/2 鼠标', handler: 'VK.Mouse', count: 0 },
      { n: 14, name: 'IDE 主通道', handler: 'VK.IDE', count: 0 },
      { n: 15, name: 'IDE 从通道', handler: 'VK.IDE2', count: 0 }
    ]
  };
  VK.irq.raise = function(n, source){
    var v = null;
    for(var i = 0; i < VK.irq.vectors.length; i++) if(VK.irq.vectors[i].n === Number(n)){ v = VK.irq.vectors[i]; break; }
    if(!v) return false;
    if(VK.irq.mask & (1 << v.n)){ VK.log('irq', 'IRQ' + v.n + ' 被屏蔽，挂起：' + (source || v.name)); return false; }
    v.count++;
    VK.syscall('irq.dispatch', { irq: v.n, handler: v.handler, source: source || v.name });
    return true;
  };
  VK.irq.maskIRQ = function(n){ VK.irq.mask |= (1 << Number(n)); VK.log('irq', '屏蔽 IRQ' + n); };
  VK.irq.unmaskIRQ = function(n){ VK.irq.mask &= ~(1 << Number(n)); VK.log('irq', '解除屏蔽 IRQ' + n); };

  VK.sched = {
    quantum: 4,
    current: null,
    contextSwitches: 0,
    dispatches: 0,
    ready: [],
    lastSwitch: 0
  };
  VK.schedule = function(){
    var cur = VK.sched.current;
    if(cur && cur.state === 'running' && (cur.slice || 0) < VK.sched.quantum){
      cur.slice = (cur.slice || 0) + 1;
      return cur;
    }
    var best = null;
    for(var i = 0; i < VK.processes.length; i++){
      var p = VK.processes[i];
      if(p.state !== 'running' && p.state !== 'ready') continue;
      if(!best || p.priority < best.priority || (p.priority === best.priority && p.cpu < best.cpu)) best = p;
    }
    if(!best){ VK.sched.current = null; return null; }
    if(VK.sched.current !== best){
      VK.sched.contextSwitches++;
      VK.log('sched', '上下文切换 ' + (VK.sched.current ? 'PID ' + VK.sched.current.pid : '空闲') + ' -> PID ' + best.pid);
    }
    VK.sched.current = best;
    best.state = 'running';
    best.slice = 1;
    VK.sched.dispatches++;
    return best;
  };

  VK.handles = [];
  VK.nextHandle = 4;
  VK.openObject = function(pid, type, name, extra){
    var h = { handle: VK.nextHandle++, pid: Number(pid) || 0, type: String(type || 'object'), name: String(name || ''), opened: Date.now(), extra: extra || null };
    VK.handles.push(h);
    VK.syscall('object.open', { pid: h.pid, type: h.type, name: h.name });
    return h;
  };
  VK.closeObject = function(handle){
    for(var i = 0; i < VK.handles.length; i++){
      if(VK.handles[i].handle === Number(handle)){ var h = VK.handles[i]; VK.handles.splice(i, 1); VK.syscall('object.close', { handle: h.handle }); return true; }
    }
    return false;
  };

  VK.pageFaults = 0;
  VK.tlb = [];
  VK.mapPage = function(pid, vaddr, flags){
    var page = { pid: pid, vaddr: '0x' + (Number(vaddr) >>> 0).toString(16).toUpperCase(), flags: flags || 'R/W', dirty: false };
    VK.mem.pages.push(page);
    VK.mem.used += 4096;
    return page;
  };
  VK.touchPage = function(pid, vaddr){
    for(var i = 0; i < VK.mem.pages.length; i++){
      var p = VK.mem.pages[i];
      if(p.pid === pid && p.vaddr === vaddr){ p.dirty = true; VK.tlb.unshift({ pid: pid, vaddr: vaddr, t: Date.now() }); if(VK.tlb.length > 8) VK.tlb.pop(); return p; }
    }
    VK.pageFaults++;
    VK.syscall('mem.pagefault', { pid: pid, vaddr: vaddr });
    return VK.mapPage(pid, vaddr, 'R/W');
  };

  VK.syscallTable = Object.create(null);
  VK.registerSyscall = function(name, fn){ VK.syscallTable[name] = fn; };

  VK.log = function(cat, text){
    var row = { t: Date.now(), cat: cat || 'sys', text: String(text == null ? '' : text) };
    VK.logs.push(row);
    if(VK.logs.length > 600) VK.logs.shift();
    return row;
  };
  VK.alloc = function(proc){
    var pages = Math.max(1, Math.ceil((proc.mem || 524288) / 4096));
    for(var i = 0; i < pages; i++){
      VK.mem.pages.push({ pid: proc.pid, addr: 0x00400000 + VK.mem.pages.length * 4096, vaddr: '0x' + (0x00400000 + VK.mem.pages.length * 4096).toString(16).toUpperCase(), flags: 'R/W', dirty: false });
    }
    VK.mem.used += pages * 4096;
    proc.pages = pages;
    return pages;
  };
  VK.free = function(pid){
    var before = VK.mem.pages.length;
    VK.mem.pages = VK.mem.pages.filter(function(p){ return p.pid !== pid; });
    VK.mem.used = Math.max(0, VK.mem.used - (before - VK.mem.pages.length) * 4096);
  };
  VK.spawn = function(name, opts){
    opts = opts || {};
    var proc = {
      pid: VK.nextPid++,
      name: String(name || '未命名进程'),
      state: 'running',
      start: Date.now(),
      cpu: 0,
      mem: opts.mem || 524288,
      pages: 0,
      threads: opts.threads || 1,
      priority: opts.priority || 8,
      window: opts.window || null,
      path: opts.path || ''
    };
    VK.processes.push(proc);
    VK.alloc(proc);
    VK.log('proc', '创建进程 PID=' + proc.pid + ' ' + proc.name + '（' + proc.pages + ' 页）');
    return proc;
  };
  VK.kill = function(pid, reason){
    var p = null;
    for(var i = 0; i < VK.processes.length; i++){
      if(VK.processes[i].pid === pid){ p = VK.processes[i]; VK.processes.splice(i, 1); break; }
    }
    if(!p) return false;
    p.state = 'terminated';
    p.end = Date.now();
    p.reason = reason || '正常退出';
    VK.free(pid);
    VK.history.push(p);
    if(VK.history.length > 80) VK.history.shift();
    VK.log('proc', '结束进程 PID=' + pid + ' ' + p.name + '（' + p.reason + '）');
    return true;
  };
  VK.ps = function(){ return VK.processes.slice(); };
  VK.syscall = function(name, args){
    VK.syscounts[name] = (VK.syscounts[name] || 0) + 1;
    var row = { t: Date.now(), name: name, args: args || null };
    VK.callLog.push(row);
    if(VK.callLog.length > 300) VK.callLog.shift();
    var fn = VK.syscallTable[name];
    if(typeof fn === 'function'){
      try{ return fn(args); }catch(e){ VK.log('err', '系统调用 ' + name + ' 失败：' + e.message); }
    }
    return args;
  };
  VK.snapshot = function(){
    return {
      version: VK.version,
      uptime: Math.floor((Date.now() - VK.bootTime) / 1000),
      ticks: VK.ticks,
      procs: VK.ps(),
      history: VK.history.slice(-12),
      mem: { total: VK.mem.total, used: VK.mem.used, pages: VK.mem.pages.length },
      syscounts: VK.syscounts,
      devices: VK.devices,
      irq: { mask: VK.irq.mask, vectors: VK.irq.vectors, controller: VK.irq.controller },
      sched: { quantum: VK.sched.quantum, current: VK.sched.current ? VK.sched.current.pid : 0, contextSwitches: VK.sched.contextSwitches, dispatches: VK.sched.dispatches },
      handles: VK.handles.slice(-40),
      pageFaults: VK.pageFaults,
      tlb: VK.tlb.slice(),
      logs: VK.logs.slice(-120),
      calls: VK.callLog.slice(-120)
    };
  };
  VK.tickTimer = setInterval(function(){
    VK.ticks++;
    var cur = VK.schedule();
    if(cur){ cur.cpu += 1; }
    if(VK.ticks % 10 === 0) VK.irq.raise(0, '系统时钟');
  }, 1000);

  /* 把每个窗口登记为进程；关闭窗口时回收进程与内存 */
  if(!window.__VK_WRAPPED){
    window.__VK_WRAPPED = true;
    var _createWindow = window.createWindow || (typeof createWindow === 'function' ? createWindow : null);
    var _closeWindow = window.closeWindow || (typeof closeWindow === 'function' ? closeWindow : null);
    if(_createWindow){
      window.createWindow = createWindow = function(opts){
        var rec = _createWindow.apply(this, arguments);
        try{
          var pid = VK.spawn((opts && opts.title) || '窗口', {
            mem: 262144 + Math.floor(Math.random() * 262144),
            threads: 2
          }).pid;
          rec.__pid = pid;
          var h = VK.openObject(pid, 'window', (opts && opts.title) || '窗口');
          rec.__handle = h.handle;
          var p = VK.ps().filter(function(x){ return x.pid === pid; })[0];
          if(p) p.window = rec;
          VK.syscall('window.create', { pid: pid, title: opts && opts.title });
        }catch(e){ VK.log('err', '窗口登记失败：' + e.message); }
        return rec;
      };
    }
    if(_closeWindow){
      window.closeWindow = closeWindow = function(rec){
        try{
          if(rec && rec.__pid){
            VK.kill(rec.__pid, '窗口关闭');
            rec.__pid = null;
          }
          if(rec && rec.__handle){
            VK.closeObject(rec.__handle);
            rec.__handle = null;
          }
        }catch(e){}
        return _closeWindow.apply(this, arguments);
      };
    }
  }

  /* ---------------- 二、脚本宿主公共窗口 ---------------- */
  function hostWindow(name, title, w, h){
    var rec = createWindow({ title: name + ' - ' + title, icon: 'sysinfo', w: w || 640, h: h || 430 });
    var c = el('div', 'content');
    c.style.cssText = 'background:#000;padding:0;display:flex;flex-direction:column;';
    var out = el('div');
    out.style.cssText = 'flex:1;overflow:auto;color:#c0c0c0;font-family:"Courier New",monospace;font-size:13px;padding:8px;white-space:pre-wrap;';
    c.appendChild(out);
    rec.body.appendChild(c);
    var buf = [];
    function put(t){ buf.push(String(t == null ? '' : t)); out.textContent = buf.join('\n'); out.scrollTop = out.scrollHeight; }
    function clear(){ buf = []; out.textContent = ''; }
    return { rec: rec, put: put, clear: clear, out: out };
  }
  function hostBanner(put, name, kind){
    put('Windows Script Host 版本 5.6');
    put('版权所有 (C) Microsoft Corporation 1996-1998');
    put('');
    put('宿主：' + kind + '    脚本：' + name);
    put('');
  }

  /* ---------------- 三、JScript 宿主 ---------------- */
  window.__runJsScript = function(name, content){
    var h = hostWindow(name, 'Windows Script Host', 660, 440);
    var put = h.put;
    hostBanner(put, name, 'JScript');
    var fso = v7MakeFsProxy(put);
    var shell = v7MakeShell(put, h.rec);
    var quitCode = 0;
    var WScript = {
      Echo: function(){ put(Array.prototype.slice.call(arguments).join(' ')); },
      Sleep: function(ms){
        var end = Date.now() + Math.max(0, Math.min(3000, Number(ms) || 0));
        while(Date.now() < end){}
      },
      Quit: function(code){ quitCode = Number(code) || 0; throw { __wshQuit: true, code: quitCode }; },
      Arguments: { length: 0, Item: function(){ return ''; } },
      ScriptName: name,
      FullName: 'C:\\WINDOWS\\' + name,
      Name: name
    };
    function ActiveXObject(kind){
      if(/FileSystemObject/i.test(String(kind))) return fso;
      if(/WScript\.Shell|Shell\.Application/i.test(String(kind))) return shell;
      return { __kind: kind };
    }
    var consoleObj = { log: put, warn: put, error: put, info: put };
    var gui = pyGuiApi();
    try{
      VK.syscall('script.exec', { name: name, lang: 'jscript' });
      var fn = new Function('WScript', 'ActiveXObject', 'alert', 'console', 'fso', 'shell', 'gui', content);
      fn(WScript, ActiveXObject, function(t){ msgBox('Windows Script Host', String(t), 'info'); }, consoleObj, fso, shell, gui);
      put('');
      put('脚本执行完毕。退出代码：' + quitCode);
      VK.log('script', 'JScript 执行完毕 ' + name);
    }catch(e){
      if(e && e.__wshQuit){
        put('');
        put('脚本已由 WScript.Quit 终止。退出代码：' + (e.code || 0));
      }else{
        put('');
        put('运行时错误：' + (e && e.message ? e.message : String(e)));
        put('退出代码：1');
        VK.log('err', 'JScript 错误 ' + name + '：' + (e && e.message));
      }
    }
    attachMenuBar(h.rec, [
      { label: '文件', items: [
        { label: '重新运行', action: function(){ closeWindow(h.rec); setTimeout(function(){ window.__runJsScript(name, content); }, 80); } },
        { label: '关闭', action: function(){ closeWindow(h.rec); } }
      ] },
      { label: '帮助', items: [{ label: '关于 Windows Script Host', action: function(){ msgBox('关于', 'Windows Script Host 5.6\r\nJScript 引擎：浏览器内置 JavaScript 引擎。\r\n支持 WScript.Echo / Sleep / Quit、ActiveXObject、FileSystemObject、WScript.Shell。', 'info'); } }] }
    ]);
    return h.rec;
  };

  /* ---------------- 四、WSF 宿主 ---------------- */
  window.__runWsfScript = function(name, content){
    var src = String(content || '');
    var re = /<script\b[^>]*\blanguage\s*=\s*["']?([^"'>\s]+)[^>]*>([\s\S]*?)<\/script>/gi;
    var blocks = [], m;
    while((m = re.exec(src))){
      var lang = String(m[1]).toLowerCase();
      blocks.push({ lang: /vb/i.test(lang) ? 'vbscript' : (/jscript|javascript|js/i.test(lang) ? 'jscript' : lang), code: m[2] });
    }
    if(!blocks.length){
      /* 没有 <script> 标记时按 VBScript 处理 */
      return v7RunVbs(name, src);
    }
    var last = null;
    for(var i = 0; i < blocks.length; i++){
      if(blocks[i].lang === 'vbscript') last = v7RunVbs(name + ' [VBScript 块 ' + (i + 1) + ']', blocks[i].code);
      else if(blocks[i].lang === 'jscript') last = window.__runJsScript(name + ' [JScript 块 ' + (i + 1) + ']', blocks[i].code);
      else {
        var h = hostWindow(name, 'Windows Script Host', 600, 380);
        h.put('不支持的 WSF 脚本语言：' + blocks[i].lang);
        last = h.rec;
      }
    }
    return last;
  };

  /* ---------------- 五、Python 子集解释器 ---------------- */
  function pyStripComment(line){
    var out = '', q = null;
    for(var i = 0; i < line.length; i++){
      var ch = line[i];
      if(q){ out += ch; if(ch === q && line[i - 1] !== '\\') q = null; continue; }
      if(ch === '"' || ch === "'"){ q = ch; out += ch; continue; }
      if(ch === '#') break;
      out += ch;
    }
    return out;
  }
  function pyIndent(line){ return (line.match(/^[ \t]*/) || [''])[0].replace(/\t/g, '    ').length; }
  function pySplitArgs(s){
    var out = [], cur = '', dep = 0, q = null;
    for(var i = 0; i < s.length; i++){
      var ch = s[i];
      if(q){ cur += ch; if(ch === q && s[i - 1] !== '\\') q = null; continue; }
      if(ch === '"' || ch === "'"){ q = ch; cur += ch; continue; }
      if(ch === '(' || ch === '[' || ch === '{') dep++;
      if(ch === ')' || ch === ']' || ch === '}') dep--;
      if(ch === ',' && dep === 0){ out.push(cur.trim()); cur = ''; continue; }
      cur += ch;
    }
    if(cur.trim() !== '' || out.length) out.push(cur.trim());
    return out;
  }
  function pyParse(lines, start, indent){
    var stmts = [], i = start;
    while(i < lines.length){
      var raw = lines[i];
      if(!raw.trim() || /^\s*#/.test(raw)){ i++; continue; }
      var ind = pyIndent(raw);
      if(ind < indent) break;
      if(ind > indent){ i++; continue; }
      var t = pyStripComment(raw).trim();
      var head = t.replace(/:\s*$/, '');
      if(/^if\s+/.test(head)){
        var branches = [];
        var cond = head.slice(3).trim();
        var b = pyParse(lines, i + 1, indent + 4);
        branches.push({ cond: cond, body: b.stmts });
        i = b.next;
        while(i < lines.length && pyIndent(lines[i]) === indent && /^(elif|else)\b/.test(pyStripComment(lines[i]).trim())){
          var et = pyStripComment(lines[i]).trim().replace(/:\s*$/, '');
          var bb = pyParse(lines, i + 1, indent + 4);
          i = bb.next;
          if(/^elif\s+/.test(et)) branches.push({ cond: et.slice(5).trim(), body: bb.stmts });
          else { branches.push({ cond: 'True', body: bb.stmts }); break; }
        }
        stmts.push({ type: 'if', branches: branches });
        continue;
      }
      if(/^for\s+/.test(head)){
        var fm = head.match(/^for\s+([A-Za-z_]\w*)\s+in\s+(.+)$/);
        var fb = pyParse(lines, i + 1, indent + 4);
        stmts.push({ type: 'for', v: fm ? fm[1] : 'i', expr: fm ? fm[2] : '[]', body: fb.stmts });
        i = fb.next; continue;
      }
      if(/^while\s+/.test(head)){
        var wb = pyParse(lines, i + 1, indent + 4);
        stmts.push({ type: 'while', expr: head.slice(6).trim(), body: wb.stmts });
        i = wb.next; continue;
      }
      if(/^def\s+/.test(head)){
        var dm = head.match(/^def\s+([A-Za-z_]\w*)\s*\((.*?)\)$/);
        var db = pyParse(lines, i + 1, indent + 4);
        stmts.push({ type: 'def', name: dm ? dm[1] : 'func', args: dm ? pySplitArgs(dm[2]).filter(Boolean) : [], body: db.stmts });
        i = db.next; continue;
      }
      stmts.push({ type: 'simple', text: t });
      i++;
    }
    return { stmts: stmts, next: i };
  }

  var PY = {
    len: function(x){ return x == null ? 0 : (x.length != null ? x.length : Object.keys(x).length); },
    str: function(x){ return String(x == null ? '' : x); },
    int: function(x){ return parseInt(x, 10) || 0; },
    float: function(x){ return parseFloat(x) || 0; },
    abs: function(x){ return Math.abs(Number(x) || 0); },
    min: function(){ return Math.min.apply(Math, arguments); },
    max: function(){ return Math.max.apply(Math, arguments); },
    sum: function(a){ var s = 0; (a || []).forEach(function(x){ s += Number(x) || 0; }); return s; },
    sorted: function(a){ return (a || []).slice().sort(function(x, y){ return x > y ? 1 : (x < y ? -1 : 0); }); },
    list: function(x){ return x == null ? [] : (typeof x === 'string' ? x.split('') : Array.prototype.slice.call(x)); },
    range: function(a, b, c){
      var start = 0, stop = Number(a) || 0, step = 1;
      if(b !== undefined){ start = Number(a) || 0; stop = Number(b) || 0; step = Number(c) || 1; }
      if(step === 0) step = 1;
      var out = [], guard = 0;
      for(var i = start; step > 0 ? i < stop : i > stop; i += step){
        out.push(i);
        if(++guard > 100000) break;
      }
      return out;
    },
    'in': function(a, b){
      if(b == null) return false;
      if(typeof b === 'string') return b.indexOf(String(a)) >= 0;
      return (b || []).indexOf(a) >= 0;
    },
    open: function(p, mode){
      var path = String(p == null ? '' : p).replace(/\//g, '\\').replace(/\\\\+/g, '\\').replace(/^([A-Za-z]:)([^\\])/, '$1\\$2');
      mode = String(mode == null ? 'r' : mode);
      var node = getNode(path);
      var buf = (node && node.type !== 'dir' && node.content != null) ? String(node.content) : '';
      var pos = 0;
      function flush(){
        var parts = path.split('\\'), nm = parts.pop(), par = getNode(parts.join('\\'));
        if(!par || par.type !== 'dir') return;
        par.children = par.children || [];
        var ex = par.children.filter(function(c){ return c.name.toLowerCase() === nm.toLowerCase(); })[0];
        if(ex){ ex.content = buf; ex.size = Math.max(1, Math.ceil(buf.length / 1024)) + ' KB'; }
        else par.children.push(F(nm, Math.max(1, Math.ceil(buf.length / 1024)) + ' KB', buf));
        if(window.__snapFS) setTimeout(window.__snapFS, 100);
        if(window.deskRefresh) setTimeout(window.deskRefresh, 80);
      }
      return {
        __isFile: true,
        name: path,
        mode: mode,
        read: function(n){
          if(n == null || n < 0) n = buf.length;
          var r = buf.slice(pos, pos + Number(n));
          pos += r.length;
          return r;
        },
        readline: function(){
          if(pos >= buf.length) return '';
          var idx = buf.indexOf('\n', pos);
          if(idx < 0) idx = buf.length;
          var r = buf.slice(pos, idx).replace(/\r$/, '');
          pos = idx + 1;
          return r;
        },
        readlines: function(){ var out = [], l; while((l = this.readline()) !== '' || pos < buf.length) out.push(l); return out; },
        write: function(s){ buf += String(s == null ? '' : s); flush(); return buf.length; },
        writelines: function(a){ (a || []).forEach(function(s){ buf += String(s); }); flush(); },
        close: function(){ flush(); return 0; }
      };
    },
    print: function(){}
  };

  function pyEval(expr, env){
    var s = String(expr == null ? '' : expr).trim();
    s = s.replace(/\bTrue\b/g, 'true').replace(/\bFalse\b/g, 'false').replace(/\bNone\b/g, 'null')
         .replace(/\band\b/g, '&&').replace(/\bor\b/g, '||').replace(/\bnot\b/g, '!');
    s = s.replace(/\blen\s*\(/g, '__py.len(').replace(/\bstr\s*\(/g, '__py.str(')
         .replace(/\bint\s*\(/g, '__py.int(').replace(/\bfloat\s*\(/g, '__py.float(')
         .replace(/\babs\s*\(/g, '__py.abs(').replace(/\bmin\s*\(/g, '__py.min(')
         .replace(/\bmax\s*\(/g, '__py.max(').replace(/\bsum\s*\(/g, '__py.sum(')
         .replace(/\bsorted\s*\(/g, '__py.sorted(').replace(/\blist\s*\(/g, '__py.list(')
         .replace(/\brange\s*\(/g, '__py.range(')
         .replace(/\bopen\s*\(/g, '__py.open(');
    /* Python 字符串里的 Windows 路径：JS 会吞掉 \P 这类转义，先补成 \\ */
    s = s.replace(/\\(?![\\'"nrtbfv0-9xuN])/g, '\\\\');
    s = s.replace(/\.append\s*\(/g, '.push(').replace(/\.upper\s*\(/g, '.toUpperCase(')
         .replace(/\.lower\s*\(/g, '.toLowerCase(').replace(/\.strip\s*\(/g, '.trim(')
         .replace(/\.split\s*\(/g, '.split(').replace(/\.join\s*\(/g, '.join(');
    try{
      var fn = new Function('__env', '__py', 'with(__env){ return (' + s + '); }');
      return fn(env, PY);
    }catch(e){
      return '';
    }
  }

  function pyMakeEnv(parent){
    var target = Object.create(parent || null);
    return new Proxy(target, {
      has: function(t, k){
        /* 让 with 不要吞掉解释器自身的 __py 参数 */
        if(k === '__py' || k === '__env') return false;
        return true;
      },
      get: function(t, k){
        if(k === Symbol.unscopables) return undefined;
        if(k in t) return t[k];
        if(k in PY) return PY[k];
        return '';
      },
      set: function(t, k, v){ t[k] = v; return true; }
    });
  }

  function pyRunBlock(stmts, env, out, state){
    for(var i = 0; i < stmts.length; i++){
      var st = stmts[i];
      if(++state.steps > 200000){ out('执行步数过多，已中止。'); return; }
      if(st.type === 'if'){
        var done = false;
        for(var j = 0; j < st.branches.length; j++){
          if(pyEval(st.branches[j].cond, env)){ pyRunBlock(st.branches[j].body, env, out, state); done = true; break; }
        }
        if(done) continue;
      }else if(st.type === 'for'){
        var iter = pyEval(st.expr, env);
        if(iter == null) iter = [];
        if(typeof iter === 'string') iter = iter.split('');
        if(!iter.length){ continue; }
        for(var k = 0; k < iter.length; k++){
          env[st.v] = iter[k];
          try{ pyRunBlock(st.body, env, out, state); }
          catch(e){ if(e && e.__pyBreak) break; if(e && e.__pyContinue) continue; throw e; }
          if(state.returned || state.stopped) return;
        }
      }else if(st.type === 'while'){
        var guard = 0;
        while(pyEval(st.expr, env)){
          try{ pyRunBlock(st.body, env, out, state); }
          catch(e){ if(e && e.__pyBreak) break; if(e && e.__pyContinue) continue; throw e; }
          if(state.returned || state.stopped || ++guard > 10000) break;
        }
      }else if(st.type === 'def'){
        (function(def){
          env[def.name] = function(){
            var child = pyMakeEnv(env);
            for(var a = 0; a < def.args.length; a++) child[def.args[a]] = arguments[a];
            try{ pyRunBlock(def.body, child, out, state); }
            catch(e){ if(e && Object.prototype.hasOwnProperty.call(e, '__pyReturn')) return e.value; throw e; }
            return '';
          };
        })(st);
      }else{
        var t = st.text;
        if(!t) continue;
        if(/^pass$/.test(t)) continue;
        if(/^break$/.test(t)) throw { __pyBreak: true };
        if(/^continue$/.test(t)) throw { __pyContinue: true };
        if(/^return\b/.test(t)){
          var rv = t.replace(/^return\b/, '').trim();
          throw { __pyReturn: true, value: rv ? pyEval(rv, env) : '' };
        }
        if(/^import\s+/.test(t)){ out('（已加载模块：' + t.replace(/^import\s+/, '') + '）'); continue; }
        if(/^print\s*\(/.test(t)){
          var inner = t.replace(/^print\s*\(/, '').replace(/\)\s*$/, '');
          var vals = pySplitArgs(inner).map(function(x){ return pyEval(x, env); });
          out(vals.join(' '));
          continue;
        }
        var am = t.match(/^([A-Za-z_]\w*)\s*(\+=|-=|\*=|\/=|=)\s*(.+)$/);
        if(am){
          var val = pyEval(am[3], env);
          if(am[2] === '+=') env[am[1]] = (env[am[1]] || 0) + val;
          else if(am[2] === '-=') env[am[1]] = (env[am[1]] || 0) - val;
          else if(am[2] === '*=') env[am[1]] = (env[am[1]] || 0) * val;
          else if(am[2] === '/=') env[am[1]] = (env[am[1]] || 0) / val;
          else env[am[1]] = val;
          continue;
        }
        pyEval(t, env);
      }
    }
  }

  /* Python GUI：用真实 Win98 窗口承载控件，而不是只打印文字 */
  function pyGuiApi(){
    var opened = [];
    function add(rec){ opened.push(rec); return rec; }
    function win(title, w, h){
      var rec = add(createWindow({ title: String(title || 'Python GUI'), icon: 'api', w: Number(w) || 360, h: Number(h) || 240 }));
      var area = el('div', 'content');
      area.style.cssText = 'position:relative;background:#c0c0c0;padding:0;overflow:auto;';
      rec.body.appendChild(area);
      function place(node, x, y, width, height){
        node.style.position = 'absolute';
        node.style.left = (Number(x) || 0) + 'px';
        node.style.top = (Number(y) || 0) + 'px';
        if(width) node.style.width = (typeof width === 'number' ? width + 'px' : width);
        if(height) node.style.height = (typeof height === 'number' ? height + 'px' : height);
        area.appendChild(node);
        return node;
      }
      var api = {
        __rec: rec,
        title: String(title || 'Python GUI'),
        label: function(text, x, y, width){
          var n = el('div', '', String(text == null ? '' : text));
          n.style.cssText = 'font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;white-space:pre-wrap;';
          place(n, x, y, width);
          return n;
        },
        button: function(text, x, y, cb, width){
          var b = button(String(text == null ? '确定' : text), function(){
            try{ if(typeof cb === 'function') cb(); else if(typeof cb === 'string' && typeof window[cb] === 'function') window[cb](); }
            catch(e){ msgBox('Python GUI', '回调错误：' + (e && e.message ? e.message : e), 'error'); }
          }, Number(width) || 80);
          place(b, x, y, Number(width) || 80, 24);
          return b;
        },
        entry: function(x, y, width){
          var inp = document.createElement('input');
          inp.className = 'fld';
          inp.style.cssText = 'height:22px;font-size:12px;';
          place(inp, x, y, Number(width) || 180, 22);
          return {
            __input: inp,
            get: function(){ return inp.value; },
            set: function(v){ inp.value = String(v == null ? '' : v); return inp.value; },
            value: function(){ return inp.value; },
            focus: function(){ inp.focus(); }
          };
        },
        text: function(x, y, width, height){
          var ta = document.createElement('textarea');
          ta.className = 'fld';
          ta.style.cssText = 'font:12px "Courier New",monospace;resize:none;';
          place(ta, x, y, Number(width) || 260, Number(height) || 100);
          return {
            __input: ta,
            get: function(){ return ta.value; },
            set: function(v){ ta.value = String(v == null ? '' : v); return ta.value; },
            value: function(){ return ta.value; },
            append: function(v){ ta.value += String(v == null ? '' : v); return ta.value; }
          };
        },
        checkbox: function(text, x, y){
          var lab = document.createElement('label');
          lab.style.cssText = 'font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;white-space:nowrap;';
          var inp = document.createElement('input');
          inp.type = 'checkbox';
          lab.appendChild(inp);
          lab.appendChild(document.createTextNode(' ' + String(text == null ? '' : text)));
          place(lab, x, y, null, 20);
          return {
            __input: inp,
            get: function(){ return inp.checked; },
            set: function(v){ inp.checked = !!v; return inp.checked; },
            value: function(){ return inp.checked; }
          };
        },
        close: function(){ closeWindow(rec); },
        setTitle: function(t){ setWinTitle(rec, String(t == null ? '' : t)); api.title = String(t); return api; }
      };
      rec.onClose = function(){ opened = opened.filter(function(x){ return x !== rec; }); };
      return api;
    }
    return {
      window: win,
      Tk: function(){ return win('Python GUI', 360, 240); },
      msgbox: function(title, text){ msgBox(String(title || 'Python GUI'), String(text == null ? '' : text), 'info'); return 1; },
      alert: function(text){ msgBox('Python GUI', String(text == null ? '' : text), 'info'); return 1; },
      error: function(text){ msgBox('Python GUI', String(text == null ? '' : text), 'error'); return 1; },
      mainloop: function(){ return 0; },
      quit: function(){ opened.slice().forEach(function(r){ try{ closeWindow(r); }catch(e){} }); opened = []; return 0; }
    };
  }

  window.__runPyScript = function(name, content){
    var guiOnly = /\bgui\.(window|Tk|msgbox|alert|error)\b/i.test(String(content || '')) && !/\bprint\s*\(/i.test(String(content || ''));
    var h = guiOnly ? null : hostWindow(name, 'Python 解释器', 660, 440);
    var logBuf = [];
    var put = h ? h.put : function(t){ logBuf.push(String(t == null ? '' : t)); };
    if(h){
      put('Python 2.0 (Windows 98 模拟环境)');
      put('基于 VK 内核的解释器 · 输入脚本直接执行');
      put('');
    }
    var lines = String(content || '').replace(/\r\n?/g, '\n').split('\n');
    var tree = pyParse(lines, 0, 0);
    var env = pyMakeEnv(null);
    env.__name__ = '__main__';
    env.gui = pyGuiApi();
    env.GUI = env.gui;
    var state = { steps: 0, returned: false, stopped: false };
    try{
      VK.syscall('script.exec', { name: name, lang: 'python' });
      pyRunBlock(tree.stmts, env, put, state);
      put('');
      put('脚本执行完毕。');
      VK.log('script', 'Python 执行完毕 ' + name);
    }catch(e){
      if(e && Object.prototype.hasOwnProperty.call(e, '__pyReturn')) put('返回值：' + e.value);
      else {
        var emsg = '运行时错误：' + (e && e.message ? e.message : String(e));
        put(emsg); put('退出代码：1');
        if(guiOnly) msgBox('Python 解释器', emsg, 'error');
      }
    }
    if(h){
      attachMenuBar(h.rec, [
        { label: '文件', items: [
          { label: '重新运行', action: function(){ closeWindow(h.rec); setTimeout(function(){ window.__runPyScript(name, content); }, 80); } },
          { label: '关闭', action: function(){ closeWindow(h.rec); } }
        ] },
        { label: '帮助', items: [{ label: '关于 Python', action: function(){ msgBox('关于', 'Python 2.0 子集解释器\r\n支持 print、变量、if/elif/else、for、while、def、列表、range、len、str、int、float、sum、sorted，以及 gui 模块。', 'info'); } }] }
      ]);
    }
    return h ? h.rec : null;
  };

  /* ---------------- 六、内核监视器 ---------------- */
  window.openKernelMonitor = function(){
    var rec = createWindow({ title: '内核监视器 - VK ' + VK.version, icon: 'sysinfo', w: 820, h: 500 });
    var body = el('div', 'content');
    body.style.cssText = 'padding:3px;display:flex;flex-direction:column;gap:3px;';
    rec.body.appendChild(body);
    var tabs = el('div');
    tabs.style.cssText = 'display:flex;gap:3px;';
    body.appendChild(tabs);
    var page = el('div');
    page.style.cssText = 'flex:1;overflow:auto;background:#fff;border:1px solid;border-color:#808080 #fff #fff #808080;padding:4px;font-family:"宋体";font-size:12px;';
    body.appendChild(page);
    var status = el('div');
    status.style.cssText = 'height:20px;font-size:12px;color:#000080;padding:1px 4px;';
    body.appendChild(status);
    var timer = null, tab = 'proc';
    var tabDefs = [['proc','进程'],['mem','内存'],['sched','调度'],['irq','中断'],['sys','系统调用'],['obj','对象'],['dev','设备'],['log','内核日志']];
    var btns = [];
    function drawTabs(){
      tabs.innerHTML = '';
      tabDefs.forEach(function(d){
        var b = button(d[1], function(){ tab = d[0]; draw(); }, 70);
        b.style.height = '22px';
        if(tab === d[0]) b.style.fontWeight = 'bold';
        tabs.appendChild(b); btns.push(b);
      });
    }
    function table(headers, rows){
      var html = '<table style="border-collapse:collapse;width:100%"><tr>';
      headers.forEach(function(h){ html += '<th style="border:1px solid #808080;background:#c0c0c0;padding:2px 5px;text-align:left">' + esc(h) + '</th>'; });
      html += '</tr>';
      rows.forEach(function(r){
        html += '<tr>';
        r.forEach(function(c){ html += '<td style="border:1px solid #d0d0d0;padding:2px 5px;white-space:nowrap">' + esc(c) + '</td>'; });
        html += '</tr>';
      });
      return html + '</table>';
    }
    function draw(){
      var s = VK.snapshot();
      status.textContent = '运行时间 ' + s.uptime + ' 秒 · 调度 ' + s.ticks + ' tick · 进程 ' + s.procs.length + ' · 切换 ' + s.sched.contextSwitches + ' · 内存 ' + (s.mem.used / 1024).toFixed(0) + ' KB / ' + (s.mem.total / 1024 / 1024) + ' MB';
      if(tab === 'proc'){
        var rows = s.procs.map(function(p){
          return [p.pid, p.name, p.state, p.cpu + ' tick', (p.pages * 4) + ' KB', p.threads, p.window ? '有' : '无'];
        });
        if(s.history.length){
          s.history.forEach(function(p){ rows.push([p.pid, p.name, 'terminated', p.cpu + ' tick', '0 KB', p.threads, '-']); });
        }
        page.innerHTML = table(['PID','进程名','状态','CPU','内存','线程','窗口'], rows);
      }else if(tab === 'mem'){
        var pct = Math.min(100, s.mem.used / s.mem.total * 100);
        page.innerHTML = '<div style="margin:8px 0">物理内存：' + (s.mem.used / 1024).toFixed(0) + ' KB / ' + (s.mem.total / 1024 / 1024) + ' MB</div>' +
          '<div style="height:18px;border:1px solid #808080;background:#e0e0e0"><div style="height:100%;width:' + pct + '%;background:#000080"></div></div>' +
          '<div style="margin-top:10px">已分配页：' + s.mem.pages + ' 页（4 KB/页）</div>' +
          '<div style="margin-top:4px">空闲页：' + (s.mem.total / 4096 - s.mem.pages) + ' 页</div>' +
          '<div style="margin-top:4px">缺页次数：' + s.pageFaults + ' · TLB 条目：' + s.tlb.length + '</div>';
      }else if(tab === 'sched'){
        var rowsS = s.procs.map(function(p){
          return [p.pid, p.name, p.priority, p.slice || 0, p.cpu + ' tick', p.state];
        });
        page.innerHTML = '<div style="margin:6px 0">调度器：优先级抢占 + 时间片轮转 · 时间片 ' + s.sched.quantum + ' tick · 当前 PID ' + (s.sched.current || '空闲') + ' · 上下文切换 ' + s.sched.contextSwitches + ' 次</div>' +
          table(['PID','进程名','优先级','时间片','累计 CPU','状态'], rowsS);
      }else if(tab === 'irq'){
        var rowsI = s.irq.vectors.map(function(v){
          return ['IRQ' + v.n, v.name, v.handler, v.count, (s.irq.mask & (1 << v.n)) ? '已屏蔽' : '开放'];
        });
        page.innerHTML = '<div style="margin:6px 0">中断控制器：' + s.irq.controller + ' · 屏蔽字 0x' + (s.irq.mask >>> 0).toString(16).toUpperCase() + '</div>' +
          table(['中断','设备','处理程序','触发次数','状态'], rowsI);
      }else if(tab === 'obj'){
        page.innerHTML = '<div style="margin:6px 0">内核对象句柄：' + s.handles.length + ' 个（最近 40 个）</div>' +
          table(['句柄','PID','类型','名称','打开时间'], s.handles.map(function(h){
            return [h.handle, h.pid, h.type, h.name, new Date(h.opened).toLocaleTimeString('zh-CN')];
          }));
      }else if(tab === 'sys'){
        var rows2 = [];
        Object.keys(s.syscounts).sort().forEach(function(k){ rows2.push([k, s.syscounts[k]]); });
        page.innerHTML = table(['系统调用','次数'], rows2) +
          '<div style="margin-top:8px;font-weight:bold">最近调用</div>' +
          table(['时间','调用','参数'], s.calls.slice(-25).reverse().map(function(c){ return [new Date(c.t).toLocaleTimeString('zh-CN'), c.name, JSON.stringify(c.args || '')]; }));
      }else if(tab === 'dev'){
        page.innerHTML = table(['设备','类型','IRQ','状态'], s.devices.map(function(d){ return [d.name, d.type, d.irq, d.state]; }));
      }else{
        page.innerHTML = table(['时间','类别','内容'], s.logs.slice(-80).reverse().map(function(l){ return [new Date(l.t).toLocaleTimeString('zh-CN'), l.cat, l.text]; }));
      }
    }
    drawTabs();
    draw();
    timer = setInterval(draw, 1000);
    rec.onClose = function(){ if(timer) clearInterval(timer); };
    attachMenuBar(rec, [
      { label: '查看', items: [
        { label: '刷新', action: draw },
        { label: '结束选中进程', action: function(){
          var v = prompt('结束进程', '输入 PID：', '');
          var pid = parseInt(v, 10);
          if(pid && VK.kill(pid, '由内核监视器结束')) draw();
        } },
        { label: '关闭', action: function(){ closeWindow(rec); } }
      ] },
      { label: '帮助', items: [{ label: '关于 VK', action: function(){ msgBox('关于 VK', 'VK 虚拟内核 ' + VK.version + '\r\n进程调度 / 4KB 分页内存 / 系统调用 / 设备表。\r\n所有窗口都是内核进程。', 'info'); } }] }
    ]);
    return rec;
  };

  /* ---------------- 七、开始菜单入口 ---------------- */
  function addKernelMenu(){
    try{
      var items = window.START_ITEMS;
      if(!items) return;
      var sys = null;
      for(var i = 0; i < items.length; i++){ if(/系统工具/.test(items[i].label || '')){ sys = items[i]; break; } }
      if(!sys) return;
      sys.sub = sys.sub || [];
      var exists = sys.sub.some(function(x){ return /内核监视器/.test(x.label || ''); });
      if(exists) return;
      sys.sub.push({ label: '内核监视器', icon: 'sysinfo', action: window.openKernelMonitor });
      if(window.buildStartMenu) window.buildStartMenu();
      VK.log('sys', '开始菜单已登记内核监视器');
    }catch(e){}
  }
  setTimeout(addKernelMenu, 3000);
  setTimeout(addKernelMenu, 6000);

  window.__VK = VK;
  window.__PY = PY;
  window.__pyDebug = function(code){
    var lines = String(code || '').replace(/\r\n?/g, '\n').split('\n');
    var tree = pyParse(lines, 0, 0);
    var out = [];
    var env = pyMakeEnv(null);
    pyRunBlock(tree.stmts, env, function(t){ out.push(String(t)); }, { steps: 0, returned: false, stopped: false });
    return { tree: tree, out: out };
  };
  window.__runtime = {
    kernel: VK,
    js: window.__runJsScript,
    wsf: window.__runWsfScript,
    py: window.__runPyScript,
    monitor: window.openKernelMonitor
  };
})();
