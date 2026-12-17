"use strict";
/* ============================================================
   Windows 98 模拟系统 · 第十一模块
   DOS 启动菜单 / 启动修复 / 重新安装（替代 WinRE 图形恢复环境）

   · 蓝屏按下任意键 → 自动重启 → 不进入系统，进入黑底 DOS 菜单
   · ↑↓ 选择，Enter 确定：继续启动 / 尝试修复 / 重新安装
   ============================================================ */
(function(){

  var KEY = 'w98.boot.menu';
  var FONT = 'Fixedsys,Terminal,"宋体","SimSun",monospace';

  function setFlag(on){
    try{
      if(on) localStorage.setItem(KEY, '1');
      else localStorage.removeItem(KEY);
    }catch(e){}
  }
  function hasFlag(){
    try{ return localStorage.getItem(KEY) === '1'; }catch(e){ return false; }
  }

  function bigScreen(){
    var old = document.getElementById('dosboot');
    if(old) old.remove();
    var b = document.createElement('div');
    b.id = 'dosboot';
    b.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;background:#000;color:#c0c0c0;' +
      'z-index:260000;font-family:' + FONT + ';font-size:16px;line-height:1.32;' +
      'padding:34px 46px;white-space:pre;overflow:hidden;cursor:default;';
    document.body.appendChild(b);
    return b;
  }

  /* ---------- 蓝屏之后：自动重启，但进 DOS 启动菜单 ---------- */
  window.__restartToMenu = function(){
    setFlag(true);
    var b = bigScreen();
    b.textContent =
      'Windows 正在关机...\n\n\n\n' +
      '                    正在重新启动计算机，请稍候 ...';
    document.body.style.background = '#000';
    setTimeout(function(){ location.reload(); }, 2600);
  };

  /* ---------- 黑底 DOS 启动菜单 ---------- */
  var inMenu = false;
  function showStartupMenu(){
    var b = bigScreen();
    inMenu = true;
    var idx = 0, timer = 30, keyHandler = null;

    var items = [
      { text: '继续启动系统',        note: '正常加载 Windows 98' },
      { text: '尝试修复系统文件',    note: '扫描并重建损坏的核心文件' },
      { text: '重新安装 Windows 98', note: '格式化 C: 盘并重装系统' }
    ];

    function paint(){
      var s = '';
      s += 'Microsoft Windows 98 Startup Menu\n';
      s += '=================================\n\n';
      items.forEach(function(it, i){
        var cur = (i === idx);
        s += '   ' + (cur ? '>' : ' ') + ' ' + (i + 1) + '. ' + it.text + '\n';
      });
      s += '\n   ' + items[idx].note + '\n\n';
      s += '   ↑↓ 选择      Enter 确定      数字键 1-3 直接选择\n';
      s += '   ' + (timer > 0 ? '将在 ' + timer + ' 秒后自动选择第 1 项' : ' ') + '\n\n';
      s += 'Enter a choice: ' + (idx + 1);
      b.textContent = s;
    }

    function finish(choice){
      if(!inMenu) return;
      inMenu = false;
      if(keyHandler) document.removeEventListener('keydown', keyHandler, true);
      if(choice === 1) continueBoot();
      else if(choice === 2) runRepair();
      else installSystem();
    }

    function onKey(e){
      var k = e.key;
      if(k === 'ArrowUp' || k === 'Up'){ idx = (idx + items.length - 1) % items.length; timer = 30; paint(); }
      else if(k === 'ArrowDown' || k === 'Down'){ idx = (idx + 1) % items.length; timer = 30; paint(); }
      else if(k === 'Enter'){ finish(idx + 1); }
      else if(k === '1' || k === '2' || k === '3'){ finish(Number(k)); }
      else if(k === 'Escape'){ /* 保持菜单 */ }
      else { paint(); }
      try{ e.preventDefault(); e.stopPropagation(); }catch(ex){}
    }

    var iv = setInterval(function(){
      if(!inMenu){ clearInterval(iv); return; }
      if(timer > 0){ timer--; paint(); }
      else { clearInterval(iv); finish(1); }
    }, 1000);

    paint();
    keyHandler = onKey;
    document.addEventListener('keydown', keyHandler, true);
    b.tabIndex = 0;
    try{ b.focus(); }catch(e){}
    window.__recoveryMenuActive = true;
    return b;
  }

  /* ---------- 1. 继续启动：交给正常开机流程做真正的依赖校验 ---------- */
  function continueBoot(){
    var b = document.getElementById('dosboot');
    if(b){
      b.textContent = 'Microsoft Windows 98\n\n正在启动 Windows 98 ...';
    }
    setFlag(false);
    window.__RECOVERY_BOOT = false;
    setTimeout(function(){ location.reload(); }, 900);
  }

  /* ---------- 2. 尝试修复：DOS 风格逐行扫描 ---------- */
  function runRepair(){
    var b = bigScreen();
    var lines = [];
    function out(t){
      lines.push(t);
      if(lines.length > 30) lines.shift();
      b.textContent = 'Microsoft ScanDisk / 系统文件修复\n' +
        '==================================\n\n' + lines.join('\n');
    }

    var list = (typeof SYSFILES !== 'undefined' && SYSFILES) ? SYSFILES : [];
    var fixed = 0, okCount = 0, i = 0;
    var dubious = [];

    out('正在检查文件系统 ...');
    out('文件系统类型: FAT32      簇大小: 4,096 字节');
    out('');

    var iv = setInterval(function(){
      if(i >= list.length){
        clearInterval(iv);
        out('');
        out('------------------------------------');
        out('检查完成: 共 ' + list.length + ' 个核心文件');
        out('  正常 ' + okCount + ' 个，已修复 ' + fixed + ' 个');
        if(dubious.length) out('  未能修复 ' + dubious.length + ' 个: ' + dubious.join('、'));
        out('');
        out('按任意键返回启动菜单 ...');
        var back = function(e){
          document.removeEventListener('keydown', back, true);
          document.removeEventListener('mousedown', back, true);
          try{ e.preventDefault(); e.stopPropagation(); }catch(ex){}
          b.remove();
          setFlag(true);
          showStartupMenu();
        };
        setTimeout(function(){
          document.addEventListener('keydown', back, true);
          document.addEventListener('mousedown', back, true);
        }, 400);
        return;
      }
      var f = list[i];
      var path = f[0];
      var node = (typeof getNode === 'function') ? getNode(path) : null;
      var status = '正常';
      if(!node){
        status = '缺失，正在从安装源恢复';
        try{ if(typeof restoreSysFile === 'function') restoreSysFile(path); }catch(e){}
        if(getNode(path)){ fixed++; status = '已恢复'; } else { dubious.push(path.split('\\').pop()); }
      } else {
        var c = (typeof sysFileContent === 'function') ? (sysFileContent(path) || '') : '';
        var h = (typeof sysHash === 'function') ? sysHash(path + '|' + c.length) : '';
        var base = window.__sys && window.__sys.checks ? window.__sys.checks[path] : null;
        /* 空内容的二进制系统文件不做哈希比对，避免把正常文件误判为损坏 */
        if(c.length > 0 && base && h !== base){
          status = '校验和不符，正在重建';
          try{ if(typeof restoreSysFile === 'function') restoreSysFile(path); }catch(e){}
          fixed++;
          status = '已重建';
        } else { okCount++; }
      }
      var dots = new Array(Math.max(2, 34 - path.length % 34)).join('.');
      out('  ' + path + ' ' + dots + ' ' + status);
      i++;
    }, 26);

    window.__recoveryMenuActive = true;
    return b;
  }

  /* ---------- 3. 重新安装：确认 → 格式化 → 复制文件 → 重启 ---------- */
  function installSystem(){
    var b = bigScreen();
    b.textContent =
      'Windows 98 安装程序\n' +
      '==================================================\n\n' +
      '  警告：安装程序将格式化 C: 盘，删除全部文件、桌面内容、\n' +
      '  已保存的设置与缓存，把系统恢复到出厂状态。\n\n' +
      '  此操作无法撤销。\n\n' +
      '  按  Y  确认继续        按  N  取消返回菜单\n';
    var h = function(e){
      var k = String(e.key || '').toLowerCase();
      if(k === 'y'){
        document.removeEventListener('keydown', h, true);
        formatAndInstall(b);
      } else if(k === 'n' || k === 'escape'){
        document.removeEventListener('keydown', h, true);
        b.remove();
        showStartupMenu();
      }
      try{ e.preventDefault(); e.stopPropagation(); }catch(ex){}
    };
    document.addEventListener('keydown', h, true);
    window.__recoveryMenuActive = true;
    return b;
  }

  function formatAndInstall(b){
    var pct = 0;
    var iv = setInterval(function(){
      pct += Math.random() * 6 + 3;
      if(pct > 100) pct = 100;
      var blocks = Math.round(pct / 2);
      b.textContent = 'Windows 98 安装程序\n' +
        '==================================================\n\n' +
        '  正在格式化 C: 盘（FAT32）…… ' + Math.round(pct) + '%\n\n' +
        '  [' + new Array(blocks + 1).join('#') + new Array(51 - blocks).join('.') + ']\n\n' +
        '  正在写入文件分配表……\n  正在检查磁盘表面……';
      if(pct >= 100){
        clearInterval(iv);
        copyPhase(b);
      }
    }, 110);
  }

  function copyPhase(b){
    var files = ['COMMAND.COM','IO.SYS','MSDOS.SYS','HIMEM.SYS','EMM386.EXE',
      'KERNEL32.DLL','USER32.DLL','GDI32.DLL','SHELL32.DLL','ADVAPI32.DLL',
      'RPCRT4.DLL','OLE32.DLL','OLEAUT32.DLL','MSVCRT.DLL','COMCTL32.DLL',
      'EXPLORER.EXE','SYSTEM.DAT','USER.DAT','WIN.INI','SYSTEM.INI',
      'NOTEPAD.EXE','MSPAINT.EXE','CALC.EXE','WORDPAD.EXE','REGEDIT.EXE',
      'SFC.EXE','SCANDISK.EXE','DEFRAG.EXE','WINFILE.EXE','VMM32.VXD'];
    var i = 0;
    var iv = setInterval(function(){
      if(i >= files.length){
        clearInterval(iv);
        finishPhase(b);
        return;
      }
      var tail = files.slice(Math.max(0, i - 9), i + 1).map(function(f, k, arr){
        return '  ' + (k === arr.length - 1 ? '>' : ' ') + '  C:\\WINDOWS\\' + f;
      }).join('\n');
      b.textContent = 'Windows 98 安装程序\n' +
        '==================================================\n\n' +
        '  正在复制文件…… ' + Math.round((i + 1) / files.length * 100) + '%\n' +
        '  源：D:\\WIN98\\      目标：C:\\WINDOWS\\\n\n' + tail;
      i++;
    }, 95);
  }

  function finishPhase(b){
    b.textContent = 'Windows 98 安装程序\n' +
      '==================================================\n\n' +
      '  正在更新系统设置……\n' +
      '  正在注册组件……\n  正在写入注册表……\n  正在创建开始菜单……\n\n' +
      '  安装程序已完成。按 ENTER 重新启动计算机。';
    var h = function(e){
      if(e.key !== 'Enter') return;
      document.removeEventListener('keydown', h, true);
      try{ e.preventDefault(); }catch(ex){}
      b.textContent = 'Windows 98 安装程序\n\n  正在重新启动计算机……\n\n' +
        '  如果您的计算机没有重新启动，请按 CTRL+ALT+DEL，或手动关闭电源。';
      try{
        Object.keys(localStorage).forEach(function(k){ if(k.indexOf('w98') === 0) localStorage.removeItem(k); });
      }catch(ex){}
      try{ sessionStorage.clear(); }catch(ex){}
      setTimeout(function(){ location.reload(); }, 1800);
    };
    document.addEventListener('keydown', h, true);
  }

  window.__recoveryMenu = function(){
    return showStartupMenu();
  };
  window.__recoveryState = { pending: hasFlag };

  /* ---------- 开机阶段：真的进入黑底 DOS 菜单 ---------- */
  if(window.__RECOVERY_BOOT){
    if(document.body){
      document.body.style.background = '#000';
      showStartupMenu();
    } else {
      document.addEventListener('DOMContentLoaded', function(){
        document.body.style.background = '#000';
        showStartupMenu();
      });
    }
  }

})();
