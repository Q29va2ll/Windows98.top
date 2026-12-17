"use strict";


/* ==================================================================
   0. 基础工具
   ================================================================== */
function el(tag, cls, html){
  var e = document.createElement(tag);
  if(cls) e.className = cls;
  if(html != null) e.innerHTML = html;
  return e;
}
function $(s){ return document.querySelector(s); }
function clamp(v,a,b){ return v<a?a:(v>b?b:v); }
function esc(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function pad2(n){ return n<10 ? '0'+n : ''+n; }

var desktop   = $('#desktop');
var iconlayer = $('#iconlayer');
var winlayer  = $('#winlayer');
var taskbar   = $('#taskbar');
var tasklist  = $('#tasklist');
var startbtn  = $('#startbtn');
var startmenu = $('#startmenu');
var clockEl   = $('#clock');

/* ==================================================================
   1. 声音（Web Audio 实时合成）
   ================================================================== */
var AC = null, muted = false;

function audioCtx(){
  if(!AC){
    var Ctor = window.AudioContext || window.webkitAudioContext;
    if(!Ctor) return null;
    try { AC = new Ctor(); } catch(e){ AC = null; }
  }
  return AC;
}
function resumeAudio(){
  var c = audioCtx();
  if(c && c.state === 'suspended'){ try{ c.resume(); }catch(e){} }
}
function tone(freq, start, dur, type, vol, bendTo){
  var c = audioCtx(); if(!c || muted) return;
  var t0 = c.currentTime + start;
  var o = c.createOscillator(), g = c.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(freq, t0);
  if(bendTo) o.frequency.exponentialRampToValueAtTime(bendTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(c.destination);
  o.start(t0); o.stop(t0 + dur + 0.05);
}
function noiseBurst(start, dur, vol, freq){
  var c = audioCtx(); if(!c || muted) return;
  var t0 = c.currentTime + start;
  var len = Math.max(1, Math.floor(c.sampleRate * dur));
  var buf = c.createBuffer(1, len, c.sampleRate);
  var d = buf.getChannelData(0);
  for(var i=0;i<len;i++) d[i] = (Math.random()*2-1) * (1 - i/len);
  var src = c.createBufferSource(); src.buffer = buf;
  var f = c.createBiquadFilter(); f.type='bandpass'; f.frequency.value = freq || 2400; f.Q.value = 1.2;
  var g = c.createGain(); g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(c.destination);
  src.start(t0);
}
function sndClick(){ noiseBurst(0, 0.018, 0.04, 2600); }
function sndDing(){ tone(1318.5, 0, 0.26, 'sine', 0.09); tone(1046.5, 0.03, 0.30, 'sine', 0.06); }
function sndError(){ tone(392, 0, 0.20, 'square', 0.045); tone(311, 0.17, 0.24, 'square', 0.045); }
function sndStartup(){
  var c = audioCtx(); if(!c) return;
  resumeAudio();
  if(muted) return;
  var seq = [[261.63,0],[329.63,0.17],[392.00,0.34],[523.25,0.51]];
  for(var i=0;i<seq.length;i++){
    tone(seq[i][0], seq[i][1], 1.6, 'sine', 0.055);
    tone(seq[i][0]*2, seq[i][1], 0.9, 'triangle', 0.018);
  }
  tone(65.41, 0.00, 2.4, 'sine', 0.09);
  tone(98.00, 0.51, 1.8, 'sine', 0.06);
  tone(130.81,0.51, 1.7, 'sine', 0.045);
  tone(523.25,0.51, 2.6, 'sine', 0.05);
  tone(659.25,0.55, 2.3, 'sine', 0.036);
  tone(783.99,0.59, 2.0, 'sine', 0.028);
  noiseBurst(0.51, 0.5, 0.01, 5200);
}
function sndShutdown(){
  tone(523.25, 0.00, 0.8, 'sine', 0.06);
  tone(392.00, 0.24, 0.9, 'sine', 0.06);
  tone(261.63, 0.50, 1.5, 'sine', 0.07);
  tone(130.81, 0.50, 2.0, 'sine', 0.045);
}
function sndOpen(){ tone(880, 0, 0.05, 'sine', 0.025); }

/* ==================================================================
   2. 图标（内联 SVG，仿 Windows 98 像素风格）
   ================================================================== */
var SVGS = {
  computer:'<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="2" y="3" width="28" height="19" fill="#d8d4cc" stroke="#404040"/><rect x="3" y="4" width="26" height="2" fill="#efece4"/><rect x="4" y="6" width="24" height="13" fill="#0a7c8c"/><rect x="4" y="6" width="24" height="2" fill="#28a8b8"/><rect x="6" y="9" width="8" height="2" fill="#7fd4dc"/><rect x="12" y="22" width="8" height="3" fill="#a8a49c"/><rect x="7" y="25" width="18" height="4" fill="#d8d4cc" stroke="#404040"/><rect x="23" y="20" width="3" height="2" fill="#00c000"/></svg>',
  folder:'<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><path d="M2 8h10l3 4h15v15a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" fill="#e8b23a" stroke="#8a6000"/><path d="M3 13h26v13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" fill="#ffe27a"/><path d="M4 14h24v2H4z" fill="#fff2b0"/></svg>',
  folderopen:'<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><path d="M2 8h10l3 4h14v4H2z" fill="#e8b23a" stroke="#8a6000"/><path d="M2 12h28l-4 16H6z" fill="#ffe27a" stroke="#8a6000"/></svg>',
  drive:'<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="3" y="9" width="26" height="16" fill="#d8d4cc" stroke="#404040"/><rect x="3" y="9" width="26" height="2" fill="#efece4"/><rect x="5" y="17" width="17" height="2" fill="#808080"/><circle cx="25" cy="20" r="2" fill="#00c000" stroke="#006000"/><rect x="6" y="11" width="12" height="2" fill="#b8b4ac"/></svg>',
  floppy:'<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="4" y="4" width="24" height="24" fill="#404040"/><rect x="8" y="4" width="14" height="10" fill="#c8c8c8"/><rect x="10" y="6" width="8" height="6" fill="#808080"/><rect x="7" y="18" width="18" height="10" fill="#e0e0e0"/><rect x="10" y="20" width="10" height="2" fill="#808080"/><rect x="10" y="23" width="10" height="2" fill="#808080"/></svg>',
  doc:'<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><path d="M7 2h12l7 7v21H7z" fill="#fff" stroke="#606060"/><path d="M19 2v7h7" fill="#dcdcdc" stroke="#606060"/><path d="M11 15h11M11 19h11M11 23h7" stroke="#9a9a9a"/></svg>',
  notepad:'<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="5" y="2" width="22" height="28" fill="#fff" stroke="#606060"/><rect x="5" y="2" width="22" height="5" fill="#1a64c8"/><path d="M9 12h14M9 16h14M9 20h14M9 24h9" stroke="#9a9a9a"/></svg>',
  paint:'<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="9" y="13" width="18" height="16" fill="#d8d4cc" stroke="#505050"/><rect x="12" y="2" width="6" height="12" fill="#b07a3c" stroke="#5c3c14"/><rect x="20" y="2" width="6" height="12" fill="#b07a3c" stroke="#5c3c14"/><circle cx="13" cy="19" r="2" fill="#c02020"/><circle cx="19" cy="19" r="2" fill="#2040c0"/><circle cx="25" cy="19" r="2" fill="#20a020"/><circle cx="16" cy="25" r="2" fill="#d8c020"/><circle cx="22" cy="25" r="2" fill="#8020a0"/></svg>',
  calc:'<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="5" y="2" width="22" height="28" fill="#d8d4cc" stroke="#505050"/><rect x="8" y="5" width="16" height="7" fill="#2e5a2e"/><g fill="#606060"><rect x="8" y="15" width="4" height="3"/><rect x="14" y="15" width="4" height="3"/><rect x="20" y="15" width="4" height="3"/><rect x="8" y="20" width="4" height="3"/><rect x="14" y="20" width="4" height="3"/><rect x="20" y="20" width="4" height="3"/><rect x="8" y="25" width="4" height="2"/><rect x="14" y="25" width="4" height="2"/><rect x="20" y="25" width="4" height="2"/></g></svg>',
  dos:'<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="2" y="4" width="28" height="22" fill="#101010" stroke="#808080"/><text x="5" y="14" font-family="Consolas,monospace" font-size="8" fill="#c0c0c0">C:\&gt;</text><text x="5" y="22" font-family="Consolas,monospace" font-size="8" fill="#c0c0c0">_</text></svg>',
  ie:'<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="11" fill="#1155cc"/><circle cx="16" cy="16" r="11" fill="none" stroke="#083a8c" stroke-width="1"/><text x="16" y="24" font-family="Times New Roman,serif" font-size="22" font-style="italic" fill="#fff" text-anchor="middle">e</text><path d="M4 18c7 4 17 2 25-3" stroke="#ffcc00" stroke-width="3.2" fill="none"/></svg>',
  recycle:'<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><path d="M9 11h14l-1.5 17h-11z" fill="#bfbfbf" stroke="#505050"/><rect x="7" y="7" width="18" height="4" fill="#d8d4cc" stroke="#505050"/><path d="M14 15v10M18 15v10" stroke="#808080"/><path d="M13 4h6v3h-6z" fill="#a0a0a0"/><path d="M15 18l2-2 2 2" stroke="#2a7a2a" fill="none"/></svg>',
  network:'<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="2" y="5" width="13" height="10" fill="#d8d4cc" stroke="#404040"/><rect x="3.5" y="6.5" width="10" height="6" fill="#0a7c8c"/><rect x="17" y="12" width="13" height="10" fill="#d8d4cc" stroke="#404040"/><rect x="18.5" y="13.5" width="10" height="6" fill="#0a7c8c"/><path d="M8 15v6h15" stroke="#404040" fill="none"/><circle cx="8" cy="21" r="1.4" fill="#ffcc00"/></svg>',
  briefcase:'<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="3" y="11" width="26" height="16" fill="#a8742e" stroke="#5c3c10"/><path d="M12 11V7h8v4" fill="none" stroke="#5c3c10" stroke-width="2"/><rect x="3" y="17" width="26" height="3" fill="#7c5220"/><rect x="14" y="16" width="4" height="5" fill="#ffd24a" stroke="#8a6000"/></svg>',
  settings:'<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="9" fill="#b8b8b8" stroke="#505050"/><circle cx="16" cy="16" r="3.2" fill="#606060"/><g fill="#8a8a8a"><rect x="14" y="2" width="4" height="6"/><rect x="14" y="24" width="4" height="6"/><rect x="2" y="14" width="6" height="4"/><rect x="24" y="14" width="6" height="4"/></g></svg>',
  find:'<svg viewBox="0 0 32 32"><circle cx="14" cy="13" r="8" fill="#dff0ff" stroke="#204060" stroke-width="3"/><path d="M20 19l8 9" stroke="#603c00" stroke-width="4"/></svg>',
  run:'<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="3" y="6" width="26" height="20" fill="#fff" stroke="#606060"/><rect x="3" y="6" width="26" height="4" fill="#000080"/><text x="6" y="22" font-family="Consolas" font-size="9" fill="#000">cmd</text></svg>',
  shutdown:'<svg viewBox="0 0 32 32"><circle cx="16" cy="17" r="10" fill="none" stroke="#a00000" stroke-width="3"/><rect x="14" y="3" width="4" height="11" fill="#a00000"/></svg>',
  logoff:'<svg viewBox="0 0 32 32"><circle cx="12" cy="10" r="4.5" fill="#e8bc90" stroke="#805030"/><path d="M4 27c0-6 3.5-9 8-9s8 3 8 9" fill="#3a5fa8"/><path d="M21 12h8M25 8l4 4-4 4" stroke="#004000" stroke-width="2" fill="none"/></svg>',
  help:'<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="#ffd400" stroke="#8a6000"/><text x="16" y="24" font-family="Arial" font-size="20" font-weight="bold" fill="#000" text-anchor="middle">?</text></svg>',
  mine:'<svg viewBox="0 0 32 32"><circle cx="16" cy="18" r="9" fill="#303030"/><circle cx="13" cy="15" r="2" fill="#fff"/><path d="M16 5v5M8 9l3 4M24 9l-3 4" stroke="#303030" stroke-width="2"/></svg>',
  cards:'<svg viewBox="0 0 32 32"><rect x="4" y="8" width="15" height="21" rx="2" fill="#fff" stroke="#404040"/><rect x="12" y="4" width="15" height="21" rx="2" fill="#fff" stroke="#404040"/><text x="18" y="17" font-family="Times New Roman" font-size="11" fill="#d00000" text-anchor="middle">A</text><path d="M19 9l1.5 3 3 .4-2.2 2.1.6 3-2.9-1.5-2.9 1.5.6-3L15 12.4l3-.4z" fill="#d00000"/></svg>',
  cpanel:'<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="3" y="6" width="26" height="20" fill="#d8d4cc" stroke="#505050"/><circle cx="11" cy="16" r="4" fill="#c0c0c0" stroke="#505050"/><circle cx="21" cy="16" r="4" fill="#c0c0c0" stroke="#505050"/><rect x="9" y="15" width="4" height="2" fill="#505050"/><rect x="19" y="15" width="4" height="2" fill="#505050"/></svg>',
  printer:'<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="8" y="3" width="16" height="9" fill="#ececec" stroke="#505050"/><rect x="3" y="12" width="26" height="12" fill="#d8d4cc" stroke="#505050"/><rect x="8" y="20" width="16" height="9" fill="#fff" stroke="#505050"/><circle cx="25" cy="16" r="1.5" fill="#00c000"/></svg>',
  floppy2:'<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="4" y="4" width="24" height="24" fill="#3050a0"/><rect x="8" y="4" width="14" height="9" fill="#d0d0d0"/><rect x="7" y="17" width="18" height="11" fill="#e8e8e8"/></svg>',
  docx:'<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="5" y="2" width="22" height="28" fill="#fff" stroke="#606060"/><rect x="5" y="2" width="22" height="6" fill="#1a64c8"/><text x="6" y="20" font-family="Arial" font-size="9" fill="#1a64c8">W</text><path d="M9 22h14M9 25h10" stroke="#9a9a9a"/></svg>',
  helpbook:'<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="5" y="4" width="22" height="24" fill="#ffd400" stroke="#8a6000"/><path d="M11 10h10M11 14h10M11 18h6" stroke="#8a6000"/></svg>'
};
function ICON(name, size){
  var s = SVGS[name] || SVGS.doc;
  if(size) s = s.replace('<svg ', '<svg width="'+size+'" height="'+size+'" ');
  return s;
}

/* ==================================================================
   3. 窗口管理
   ================================================================== */
var Z = 20, openCount = 0, windowSeq = 0, ACTIVE = null;
var WINS = [];

function focusWin(w){
  if(!w) return;
  ACTIVE = w;
  Z += 1;
  w.el.style.zIndex = Z;
  for(var i=0;i<WINS.length;i++){
    WINS[i].el.classList.add('blur');
    if(WINS[i].btn) WINS[i].btn.classList.remove('active');
  }
  w.el.classList.remove('blur');
  if(w.btn) w.btn.classList.add('active');
}

function createWindow(opts){
  var o = opts || {};
  var win = el('div','win blur');
  var W = o.w || 460, H = o.h || 340;
  var maxW = winlayer.clientWidth  - 8;
  var maxH = winlayer.clientHeight - 8;
  W = Math.min(W, maxW); H = Math.min(H, maxH);
  var x = (o.x == null) ? (40 + (openCount % 9) * 28) : o.x;
  var y = (o.y == null) ? (26 + (openCount % 9) * 26) : o.y;
  openCount++;
  x = clamp(x, 0, Math.max(0, maxW - W));
  y = clamp(y, 0, Math.max(0, maxH - H));
  win.style.left = x + 'px'; win.style.top = y + 'px';
  win.style.width = W + 'px'; win.style.height = H + 'px';

  var tb = el('div','tb');
  var tbico = el('span','tbico', ICON(o.icon || 'notepad'));
  var tbtitle = el('span','tbtitle', esc(o.title || 'Windows'));
  var btns = el('span','tbbtns');
  var bMin = el('button','tbb min'); bMin.title = '最小化';
  var bMax = el('button','tbb max'); bMax.title = '最大化';
  var bClose = el('button','tbb close'); bClose.title = '关闭';
  btns.appendChild(bMin);
  if(o.maximizable !== false) btns.appendChild(bMax); else bMax.style.display='none';
  btns.appendChild(bClose);
  tb.appendChild(tbico); tb.appendChild(tbtitle); tb.appendChild(btns);

  var body = el('div','wbody');
  win.appendChild(tb); win.appendChild(body);
  winlayer.appendChild(win);

  var rec = {
    id: ++windowSeq, el: win, body: body, title: o.title || 'Windows',
    icon: o.icon || 'notepad', minimized:false, maximized:false, prevRect:null,
    onClose: o.onClose || null, btn: null, modal: !!o.modal
  };
  WINS.push(rec);

  win.addEventListener('mousedown', function(){ focusWin(rec); }, true);

  tb.addEventListener('mousedown', function(e){
    if(e.target.closest('.tbb')) return;
    if(rec.maximized) return;
    e.preventDefault();
    var sx=e.clientX, sy=e.clientY, ox=win.offsetLeft, oy=win.offsetTop;
    function mv(ev){
      var layerW = winlayer.clientWidth - win.offsetWidth;
      var layerH = winlayer.clientHeight - 24;
      win.style.left = clamp(ox + ev.clientX - sx, -win.offsetWidth + 60, Math.max(0, layerW)) + 'px';
      win.style.top  = clamp(oy + ev.clientY - sy, 0, Math.max(0, layerH)) + 'px';
    }
    function up(){ document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); }
    document.addEventListener('mousemove', mv);
    document.addEventListener('mouseup', up);
  });

  tb.addEventListener('dblclick', function(e){
    if(e.target.closest('.tbb')) return;
    if(o.maximizable === false) return;
    maximizeWindow(rec);
  });

  tb.addEventListener('contextmenu', function(e){
    e.preventDefault();
    showSystemMenu(rec, e.clientX, e.clientY);
  });

  bClose.addEventListener('click', function(e){ e.stopPropagation(); closeWindow(rec); });
  bMin.addEventListener('click', function(e){ e.stopPropagation(); minimizeWindow(rec); });
  bMax.addEventListener('click', function(e){ e.stopPropagation(); maximizeWindow(rec); });

  var btn = el('button','taskbtn');
  btn.innerHTML = '<span style="width:16px;height:16px;flex:0 0 16px;display:inline-block">'+ICON(rec.icon)+'</span><span>'+esc(rec.title)+'</span>';
  btn.addEventListener('click', function(){
    if(rec.minimized) restoreWindow(rec);
    else if(rec === ACTIVE) minimizeWindow(rec);
    else focusWin(rec);
  });
  tasklist.appendChild(btn);
  rec.btn = btn;

  if(o.resizable !== false){
    var g = el('div','rsz');
    win.appendChild(g);
    g.addEventListener('mousedown', function(e){
      if(rec.maximized) return;
      e.preventDefault(); e.stopPropagation();
      var sx=e.clientX, sy=e.clientY, ow=win.offsetWidth, oh=win.offsetHeight;
      function mv(ev){
        win.style.width  = Math.max(200, ow + ev.clientX - sx) + 'px';
        win.style.height = Math.max(110, oh + ev.clientY - sy) + 'px';
      }
      function up(){ document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); }
      document.addEventListener('mousemove', mv);
      document.addEventListener('mouseup', up);
    });
  }

  ACTIVE = rec;
  focusWin(rec);
  return rec;
}

function closeWindow(rec){
  if(rec.onClose){ try{ rec.onClose(); }catch(e){} }
  if(rec.btn) rec.btn.remove();
  rec.el.remove();
  var i = WINS.indexOf(rec); if(i>=0) WINS.splice(i,1);
  var top = null;
  for(var k=WINS.length-1;k>=0;k--){ if(!WINS[k].minimized){ top = WINS[k]; break; } }
  if(top) focusWin(top); else ACTIVE = null;
}
function minimizeWindow(rec){
  rec.minimized = true;
  rec.el.style.display = 'none';
  if(rec.btn) rec.btn.classList.remove('active');
  if(ACTIVE === rec) ACTIVE = null;
}
function restoreWindow(rec){ rec.minimized = false; rec.el.style.display = 'flex'; focusWin(rec); }
function maximizeWindow(rec){
  if(rec.maximized){
    rec.maximized = false;
    var r = rec.prevRect;
    if(r){
      rec.el.style.left = r.left+'px'; rec.el.style.top = r.top+'px';
      rec.el.style.width = r.width+'px'; rec.el.style.height = r.height+'px';
    }
  } else {
    rec.prevRect = { left:rec.el.offsetLeft, top:rec.el.offsetTop, width:rec.el.offsetWidth, height:rec.el.offsetHeight };
    rec.maximized = true;
    rec.el.style.left='0px'; rec.el.style.top='0px';
    rec.el.style.width='100%'; rec.el.style.height='100%';
  }
  focusWin(rec);
}
window.addEventListener('resize', function(){
  for(var i=0;i<WINS.length;i++){
    if(WINS[i].maximized){ WINS[i].el.style.width='100%'; WINS[i].el.style.height='100%'; }
  }
  layoutDesktopIcons();
});

/* 系统菜单（右键标题栏） */
function showSystemMenu(rec, x, y){
  showMenuAt(x, y, [
    { label:'还原(R)', disabled:!rec.maximized, action:function(){ maximizeWindow(rec); } },
    { label:'最小化(N)', action:function(){ minimizeWindow(rec); } },
    { label:'最大化(X)', disabled:!!rec.maximized, action:function(){ maximizeWindow(rec); } },
    { sep:true },
    { label:'关闭(C)', action:function(){ closeWindow(rec); } }
  ]);
}

/* 任务栏窗口排列 */
function minimizeAll(){
  for(var i=0;i<WINS.length;i++) minimizeWindow(WINS[i]);
}
function cascadeWins(){
  var k = 0;
  for(var i=0;i<WINS.length;i++){
    var w = WINS[i];
    if(w.minimized) restoreWindow(w);
    if(w.maximized) maximizeWindow(w);
    w.el.style.left = (16 + k*26) + 'px';
    w.el.style.top  = (14 + k*24) + 'px';
    k++;
  }
  focusWin(WINS[WINS.length-1]);
}
function tileWins(vertical){
  var list = WINS.filter(function(w){ return !w.minimized; });
  if(!list.length) return;
  var W = winlayer.clientWidth, H = winlayer.clientHeight;
  for(var i=0;i<list.length;i++){
    var w = list[i];
    if(w.maximized) maximizeWindow(w);
    if(vertical){
      var cw = Math.floor(W / list.length);
      w.el.style.left = (i*cw) + 'px'; w.el.style.top = '0px';
      w.el.style.width = (cw-4) + 'px'; w.el.style.height = (H-2) + 'px';
    } else {
      var ch = Math.floor(H / list.length);
      w.el.style.left = '0px'; w.el.style.top = (i*ch) + 'px';
      w.el.style.width = (W-2) + 'px'; w.el.style.height = (ch-4) + 'px';
    }
  }
}
taskbar.addEventListener('contextmenu', function(e){
  if(e.target.closest('#startbtn') || e.target.closest('.taskbtn')) return;
  e.preventDefault();
  showMenuAt(e.clientX, e.clientY, [
    { label:'层叠窗口(D)', action:cascadeWins },
    { label:'横向平铺窗口(H)', action:function(){ tileWins(false); } },
    { label:'纵向平铺窗口(I)', action:function(){ tileWins(true); } },
    { label:'最小化所有窗口(M)', action:minimizeAll },
    { sep:true },
    { label:'属性(R)', action:function(){ openTaskbarProps(); } }
  ]);
});

/* ==================================================================
   4. 菜单系统
   ================================================================== */
var TOP_MENUS = [];
function closeAllMenus(){
  for(var i=0;i<TOP_MENUS.length;i++){ TOP_MENUS[i].remove(); }
  TOP_MENUS = [];
  var open = document.querySelectorAll('.mi.open');
  for(var j=0;j<open.length;j++) open[j].classList.remove('open');
}
function buildMenu(items, level){
  level = level || 0;
  var m = el('div','dropdown');
  if(level > 0) m.style.position = 'absolute';
  for(var i=0;i<items.length;i++){
    (function(it){
      if(it.sep){ m.appendChild(el('div','msep')); return; }
      var row = el('div','mrow' + (it.disabled ? ' dis' : ''));
      row.appendChild(el('span','mico', it.icon ? ICON(it.icon) : ''));
      row.appendChild(el('span','mlab', it.label || ''));
      var subDef = it.sub || it.items;
      if(subDef){
        row.appendChild(el('span','marr',''));
        row.appendChild(buildMenu(subDef, level+1));
      } else {
        row.addEventListener('click', function(e){
          e.stopPropagation();
          if(it.disabled) return;
          closeAllMenus();
          hideStart();
          if(it.action){ try{ it.action(); }catch(err){ console.error(err); } }
        });
      }
      m.appendChild(row);
    })(items[i]);
  }
  return m;
}
function showMenuAt(x, y, items){
  closeAllMenus();
  var m = buildMenu(items, 0);
  m.style.left='0px'; m.style.top='0px';
  document.body.appendChild(m);
  var r = m.getBoundingClientRect();
  if(x + r.width > window.innerWidth) x = Math.max(0, window.innerWidth - r.width - 2);
  if(y + r.height > window.innerHeight) y = Math.max(0, window.innerHeight - r.height - 2);
  m.style.left = x+'px'; m.style.top = y+'px';
  TOP_MENUS.push(m);
  return m;
}
function attachMenuBar(winRec, defs){
  var bar = el('div','menubar');
  for(var i=0;i<defs.length;i++){
    (function(d){
      var item = el('div','mi', d.label);
      item.addEventListener('mousedown', function(e){
        e.stopPropagation();
        var wasOpen = item.classList.contains('open');
        closeAllMenus();
        if(wasOpen) return;
        item.classList.add('open');
        var r = item.getBoundingClientRect();
        var m = buildMenu(d.items, 0);
        m.style.left = r.left+'px';
        m.style.top = r.bottom+'px';
        document.body.appendChild(m);
        TOP_MENUS.push(m);
      });
      bar.appendChild(item);
    })(defs[i]);
  }
  winRec.body.appendChild(bar);
  return bar;
}

document.addEventListener('mousedown', function(e){
  if(!e.target.closest('.dropdown') && !e.target.closest('.mi') && !e.target.closest('#startmenu') && !e.target.closest('#startbtn')){
    closeAllMenus();
    hideStart();
  }
});

/* ==================================================================
   5. 时钟
   ================================================================== */
var WEEK = ['星期日','星期一','星期二','星期三','星期四','星期五','星期六'];
function updateClock(){
  var d = new Date();
  var h = d.getHours(), m = d.getMinutes();
  var ap = h < 12 ? '上午' : '下午';
  var hh = h % 12; if(hh === 0) hh = 12;
  clockEl.textContent = ap + ' ' + hh + ':' + pad2(m);
  clockEl.title = d.getFullYear() + '年' + (d.getMonth()+1) + '月' + d.getDate() + '日 ' + WEEK[d.getDay()];
}
setInterval(updateClock, 1000);
updateClock();

/* ==================================================================
   6. 桌面图标
   ================================================================== */
var DESKTOP_ICONS = [
  { key:'mycomputer', label:'我的电脑',       icon:'computer',  open:function(){ openMyComputer(); } },
  { key:'mydocs',     label:'我的文档',       icon:'folder',    open:function(){ openExplorer('C:\\我的文档'); } },
  { key:'network',    label:'网上邻居',       icon:'network',   open:function(){ openNetwork(); } },
  { key:'recycle',    label:'回收站',         icon:'recycle',   open:function(){ openRecycle(); } },
  { key:'ie',         label:'Internet Explorer', icon:'ie',     open:function(){ openIE(); } },
  { key:'outlook',    label:'Outlook Express', icon:'doc',      open:function(){ openOutlook(); } },
  { key:'briefcase',  label:'我的公文包',     icon:'briefcase', open:function(){ openBriefcase(); } }
];
var iconEls = {};

function layoutDesktopIcons(){
  var colH = Math.max(86, iconlayer.clientHeight - 12);
  var perCol = Math.max(1, Math.floor(colH / 86));
  for(var i=0;i<DESKTOP_ICONS.length;i++){
    var d = DESKTOP_ICONS[i], e = iconEls[d.key];
    if(!e || e.dataset.moved === '1') continue;
    var col = Math.floor(i / perCol), row = i % perCol;
    e.style.left = (8 + col * 88) + 'px';
    e.style.top  = (8 + row * 86) + 'px';
  }
}
function buildDesktopIcons(){
  for(var i=0;i<DESKTOP_ICONS.length;i++){
    (function(d){
      var n = el('div','dicon');
      n.innerHTML = '<div class="ico">' + ICON(d.icon) + '</div><div class="lbl">' + esc(d.label) + '</div>';
      n.dataset.key = d.key;
      n.style.left = '8px'; n.style.top = '8px';
      iconlayer.appendChild(n);
      iconEls[d.key] = n;

      n.addEventListener('mousedown', function(e){ if(e.button === 0) selectIcon(n); });
      n.addEventListener('dblclick', function(){ selectIcon(n); d.open(); sndOpen(); });
      n.addEventListener('contextmenu', function(e){
        e.preventDefault();
        selectIcon(n);
        showMenuAt(e.clientX, e.clientY, [
          { label:'打开(O)', icon:d.icon, action:d.open },
          { sep:true },
          { label:'创建快捷方式(S)', disabled:true },
          { label:'删除(D)', action:function(){ n.style.display='none'; } },
          { label:'重命名(M)', disabled:true },
          { sep:true },
          { label:'属性(R)', action:function(){ openProperties(); } }
        ]);
      });

      n.addEventListener('mousedown', function(e){
        if(e.button !== 0) return;
        var sx=e.clientX, sy=e.clientY, ox=n.offsetLeft, oy=n.offsetTop, moved=false;
        function mv(ev){
          var dx=ev.clientX-sx, dy=ev.clientY-sy;
          if(!moved && (Math.abs(dx)>3 || Math.abs(dy)>3)) moved = true;
          if(moved){
            n.style.left = clamp(ox+dx, 0, iconlayer.clientWidth-78) + 'px';
            n.style.top  = clamp(oy+dy, 0, iconlayer.clientHeight-70) + 'px';
          }
        }
        function up(){
          document.removeEventListener('mousemove', mv);
          document.removeEventListener('mouseup', up);
          if(moved) n.dataset.moved = '1';
        }
        document.addEventListener('mousemove', mv);
        document.addEventListener('mouseup', up);
      });
    })(DESKTOP_ICONS[i]);
  }
}
function selectIcon(node){
  var all = iconlayer.querySelectorAll('.dicon');
  for(var i=0;i<all.length;i++) all[i].classList.remove('sel');
  if(node) node.classList.add('sel');
}
iconlayer.addEventListener('mousedown', function(e){
  if(e.target === iconlayer) selectIcon(null);
});
iconlayer.addEventListener('contextmenu', function(e){
  if(e.target !== iconlayer && e.target !== desktop) return;
  e.preventDefault();
  showMenuAt(e.clientX, e.clientY, [
    { label:'活动桌面(A)', sub:[
      { label:'按 Web 页查看(W)', disabled:true },
      { label:'自定义桌面(C)…', action:function(){ openProperties(); } }
    ]},
    { sep:true },
    { label:'排列图标(I)', sub:[
      { label:'按名称(N)', action:layoutDesktopIcons },
      { label:'按类型(T)', action:layoutDesktopIcons },
      { label:'自动排列(A)', action:layoutDesktopIcons }
    ]},
    { label:'对齐图标(U)', action:layoutDesktopIcons },
    { sep:true },
    { label:'刷新(E)', action:function(){ flashDesktop(); } },
    { sep:true },
    { label:'粘贴(P)', disabled:true },
    { label:'粘贴快捷方式(S)', disabled:true },
    { sep:true },
    { label:'新建(W)', sub:[
      { label:'文件夹(F)', icon:'folder', action:newDesktopFolder },
      { label:'快捷方式(S)', disabled:true },
      { label:'文本文档(T)', icon:'doc', action:function(){ openNotepad('新建文本文档.txt',''); } }
    ]},
    { sep:true },
    { label:'属性(R)', action:function(){ openProperties(); } }
  ]);
});
function flashDesktop(){
  desktop.style.transition = 'filter .08s';
  desktop.style.filter = 'brightness(1.35)';
  setTimeout(function(){ desktop.style.filter = ''; }, 90);
}
function newDesktopFolder(){
  if(typeof createNewFolder === 'function'){
    createNewFolder(DESKTOP_DIR, '新建文件夹');
    try { if(typeof deskRefresh === 'function') deskRefresh(); } catch(e){}
    return;
  }
  var n = el('div','dicon');
  n.innerHTML = '<div class="ico">' + ICON('folder') + '</div><div class="lbl">新建文件夹</div>';
  n.style.left = (150 + Math.random()*180) + 'px';
  n.style.top  = (70 + Math.random()*160) + 'px';
  n.dataset.moved = '1';
  iconlayer.appendChild(n);
  n.addEventListener('dblclick', function(){ openExplorer('C:\\新建文件夹'); });
  n.addEventListener('mousedown', function(){ selectIcon(n); });
}

/* ==================================================================
   7. 开始菜单
   ================================================================== */
var START_ITEMS = [
  { label:'程序(P)', icon:'folderopen', sub:[
      { label:'附件', icon:'folder', sub:[
          { label:'游戏', icon:'folder', sub:[
              { label:'空当接龙', icon:'cards', disabled:true },
              { label:'扫雷', icon:'mine', action:function(){ openMinesweeper(); } },
              { label:'纸牌', icon:'cards', action:function(){ openSolitaire(); } }
            ]},
          { label:'计算器', icon:'calc', action:function(){ openCalc(); } },
          { label:'记事本', icon:'notepad', action:function(){ openNotepad(); } },
          { label:'画图', icon:'paint', action:function(){ openPaint(); } },
          { label:'写字板', icon:'doc', action:function(){ openWordpad(); } },
          { sep:true },
          { label:'系统工具', icon:'folder', sub:[
              { label:'磁盘扫描程序', action:function(){ runScanDisk(); } },
              { label:'磁盘碎片整理程序', action:function(){ runDefrag(); } }
            ]}
        ]},
      { label:'启动', icon:'folder', sub:[ { label:'(空)', disabled:true } ] },
      { label:'Internet Explorer', icon:'ie', action:function(){ openIE(); } },
      { label:'Outlook Express', icon:'doc', action:function(){ openOutlook(); } },
      { sep:true },
      { label:'MS-DOS 方式', icon:'dos', action:function(){ openDOS(); } },
      { label:'Windows 资源管理器', icon:'folderopen', action:function(){ openExplorer('C:\\'); } }
    ]},
  { label:'收藏夹(A)', icon:'folder', sub:[
      { label:'频道', disabled:true },
      { label:'链接', disabled:true },
      { label:'我的文档', icon:'folder', action:function(){ openExplorer('C:\\我的文档'); } }
    ]},
  { label:'文档(D)', icon:'doc', sub:[
      { label:'我的文档', icon:'folder', action:function(){ openExplorer('C:\\我的文档'); } },
      { sep:true },
      { label:'README.TXT', icon:'doc', action:function(){ openNotepad('README.TXT', DEFAULT_README); } },
      { label:'欢迎使用 Windows 98', icon:'help', action:function(){ openWelcome(); } }
    ]},
  { label:'设置(S)', icon:'settings', sub:[
      { label:'控制面板(C)', icon:'cpanel', action:function(){ openControlPanel(); } },
      { label:'打印机(P)', icon:'printer', action:function(){ openPrinters(); } },
      { label:'任务栏和开始菜单(T)…', icon:'settings', action:function(){ openTaskbarProps(); } },
      { label:'文件夹选项(O)…', disabled:true },
      { label:'活动桌面(A)', disabled:true }
    ]},
  { label:'查找(F)', icon:'find', sub:[
      { label:'文件或文件夹(F)…', action:function(){ openFind(); } },
      { label:'计算机(C)…', disabled:true },
      { label:'在 Internet 上(I)…', disabled:true }
    ]},
  { label:'帮助(H)', icon:'help', action:function(){ openHelp(); } },
  { label:'运行(R)…', icon:'run', action:function(){ openRun(); } },
  { sep:true },
  { label:'注销(L)…', icon:'logoff', action:function(){ openShutdownDialog('logoff'); } },
  { label:'关闭系统(U)…', icon:'shutdown', action:function(){ openShutdownDialog('shutdown'); } }
];

function buildStartMenu(){
  startmenu.innerHTML = '';
  var banner = el('div','smbanner','<span>Windows 98</span>');
  var items = el('div','smitems');
  for(var i=0;i<START_ITEMS.length;i++){
    (function(it){
      if(it.sep){ items.appendChild(el('div','msep')); return; }
      var row = el('div','smrow');
      row.innerHTML = '<span class="sico">' + ICON(it.icon || 'folder') + '</span><span class="slab">' + esc(it.label) + '</span>' + (it.sub ? '<span class="sarr"></span>' : '');
      if(it.sub){
        var sub = buildMenu(it.sub, 1);
        sub.style.position = 'absolute';
        row.appendChild(sub);
      } else if(it.action){
        row.addEventListener('click', function(){ hideStart(); it.action(); });
      }
      items.appendChild(row);
    })(START_ITEMS[i]);
  }
  startmenu.appendChild(banner);
  startmenu.appendChild(items);
}
function showStart(){ startmenu.classList.add('on'); startbtn.classList.add('on'); }
function hideStart(){ startmenu.classList.remove('on'); startbtn.classList.remove('on'); try { closeAllMenus(); } catch(e){} }
function toggleStart(){
  if(startmenu.classList.contains('on')) hideStart();
  else { closeAllMenus(); showStart(); }
}
startbtn.addEventListener('mousedown', function(e){ e.stopPropagation(); });
startbtn.addEventListener('click', function(e){ e.stopPropagation(); toggleStart(); });

/* ==================================================================
   8. 托盘音量
   ================================================================== */
var sndbtn = $('#sndbtn');
function renderSoundIcon(){
  sndbtn.innerHTML = muted
    ? '<svg viewBox="0 0 16 16"><path d="M2 6h3l4-3v10L5 10H2z" fill="#404040"/><path d="M11 6l4 4M15 6l-4 4" stroke="#c00000" stroke-width="1.6"/></svg>'
    : '<svg viewBox="0 0 16 16"><path d="M2 6h3l4-3v10L5 10H2z" fill="#404040"/><path d="M11 5.5c1.5 1.5 1.5 3.5 0 5" stroke="#404040" fill="none"/><path d="M12.8 3.6c2.4 2.4 2.4 6.4 0 8.8" stroke="#404040" fill="none"/></svg>';
}
sndbtn.addEventListener('click', function(){
  muted = !muted; renderSoundIcon(); if(!muted) sndDing();
});
renderSoundIcon();

/* ==================================================================
   9. 启动流程
   ================================================================== */
var bootEl = $('#boot'), bios = $('#bios'), splash = $('#splash');
var bootDone = false;

function playStartupWhenPossible(){
  var c = audioCtx(); if(!c) return;
  if(c.state === 'suspended'){
    var hint = document.createElement('div');
    hint.id = 'sndhint';
    hint.textContent = '单击任意位置以启用声音';
    document.body.appendChild(hint);
    var once = function(){
      resumeAudio();
      setTimeout(sndStartup, 60);
      if(hint.parentNode) hint.parentNode.removeChild(hint);
      document.removeEventListener('pointerdown', once);
      document.removeEventListener('keydown', once);
    };
    document.addEventListener('pointerdown', once);
    document.addEventListener('keydown', once);
  } else {
    sndStartup();
  }
}
/* 引导恢复菜单：直接跳过开机画面，交给第十一模块的 DOS 启动菜单 */
if(!window.__RECOVERY_BOOT){
  setTimeout(function(){ bios.classList.add('on'); }, 180);
  setTimeout(function(){ bios.classList.remove('on'); splash.classList.add('on'); playStartupWhenPossible(); }, 1000);
} else {
  bootEl.style.display = 'none';
}

function finishBoot(){
  if(bootDone) return;
  bootDone = true;
  bootEl.style.transition = 'opacity .55s';
  bootEl.style.opacity = '0';
  desktop.classList.add('on');
  taskbar.style.display = 'flex';
  setTimeout(function(){
    bootEl.remove();
    layoutDesktopIcons();
    openWelcome();
  }, 580);
}
if(!window.__RECOVERY_BOOT){
  setTimeout(finishBoot, 7800);
  bootEl.addEventListener('click', function(){ if(!bootDone && splash.classList.contains('on')) finishBoot(); });
}

/* ==================================================================
   10. 关机
   ================================================================== */
var shutdownEl = $('#shutdown'), shuttingEl = $('#shutting');
shutdownEl.addEventListener('click', function(){ location.reload(); });

function doShutdown(mode){
  sndShutdown();
  desktop.style.transition = 'opacity .6s'; desktop.style.opacity = '0';
  taskbar.style.transition = 'opacity .6s'; taskbar.style.opacity = '0';
  setTimeout(function(){
    shuttingEl.classList.add('on');
    setTimeout(function(){
      shuttingEl.classList.remove('on');
      shutdownEl.classList.add('on');
      if(mode === 'restart') setTimeout(function(){ location.reload(); }, 1600);
    }, 1400);
  }, 500);
}

window.__W98 = { el:el, esc:esc, clamp:clamp, ICON:ICON, createWindow:createWindow, closeWindow:closeWindow, focusWin:focusWin,
  maximizeWindow:maximizeWindow, minimizeWindow:minimizeWindow, attachMenuBar:attachMenuBar, showMenuAt:showMenuAt,
  buildMenu:buildMenu, closeAllMenus:closeAllMenus, sndClick:sndClick, sndDing:sndDing, sndError:sndError, tone:tone,
  muted:function(){ return muted; }, doShutdown:doShutdown, layoutDesktopIcons:layoutDesktopIcons,
  buildDesktopIcons:buildDesktopIcons, buildStartMenu:buildStartMenu, updateClock:updateClock, WINS:WINS };/* ==================================================================
   11. 公共对话框
   ================================================================== */
function setWinTitle(rec, t){
  rec.title = t;
  var tEl = rec.el.querySelector('.tbtitle');
  if(tEl) tEl.textContent = t;
  if(rec.btn){
    var sp = rec.btn.querySelector('span:last-child');
    if(sp) sp.textContent = t;
  }
}
function button(label, fn, w){
  var b = el('button','btn98', esc(label));
  if(w) b.style.minWidth = w + 'px';
  b.addEventListener('click', function(e){ e.stopPropagation(); sndClick(); if(fn) fn(); });
  return b;
}
function centerRect(w, h){
  return {
    x: Math.max(0, Math.round((winlayer.clientWidth - w) / 2)),
    y: Math.max(0, Math.round((winlayer.clientHeight - h) / 2) - 20)
  };
}
function msgBox(title, text, kind, onOk){
  var w = 360, h = 158, p = centerRect(w, h);
  var rec = createWindow({
    title: title || 'Windows', icon: kind === 'error' ? 'shutdown' : 'help',
    w:w, h:h, x:p.x, y:p.y, resizable:false, maximizable:false
  });
  var body = el('div','content');
  body.style.cssText = 'display:flex;align-items:flex-start;gap:14px;padding:18px 16px 8px 16px;background:#c0c0c0;';
  body.innerHTML = '<div style="width:32px;height:32px;flex:0 0 32px">' + ICON(kind === 'error' ? 'shutdown' : 'help') + '</div>' +
                   '<div style="flex:1;line-height:1.6;font-size:12px">' + esc(text).replace(/\n/g,'<br>') + '</div>';
  var row = el('div');
  row.style.cssText = 'display:flex;justify-content:center;gap:8px;padding:0 0 12px 0;background:#c0c0c0;';
  if(kind === 'quest'){
    row.appendChild(button('是', function(){ closeWindow(rec); if(onOk) onOk(true); }, 76));
    row.appendChild(button('否', function(){ closeWindow(rec); if(onOk) onOk(false); }, 76));
  } else {
    row.appendChild(button('确定', function(){ closeWindow(rec); if(onOk) onOk(true); }, 76));
  }
  rec.body.appendChild(body);
  rec.body.appendChild(row);
  if(kind === 'error') sndError(); else sndDing();
  return rec;
}

/* ==================================================================
   12. 记事本
   ================================================================== */
var DEFAULT_README =
"欢迎使用 Microsoft Windows 98\r\n" +
"================================\r\n\r\n" +
"感谢您选择 Windows 98，这是第一个为 Internet 设计的\r\n" +
"Windows 操作系统。\r\n\r\n" +
"  * 单击“开始”，指向“程序”，查看已安装的内容。\r\n" +
"  * 双击“我的电脑”浏览本机磁盘。\r\n" +
"  * 在几乎任何对象上单击右键可打开快捷菜单。\r\n" +
"  * 试试“开始”->“程序”->“附件”->“游戏”->“扫雷”。\r\n\r\n" +
"提示：按 Alt+Tab 可在正在运行的程序之间切换。\r\n\r\n" +
"版权所有 (C) Microsoft Corporation 1981-1998。保留所有权利。\r\n";

function openNotepad(title, text){
  var rec = createWindow({ title:(title || '无标题') + ' - 记事本', icon:'notepad', w:540, h:400 });
  var ta;
  var doSave = function(){
    try { localStorage.setItem('w98_note', ta.value); } catch(e){}
    sndDing();
    msgBox('记事本', '文件已保存到\nC:\\我的文档\\' + (rec.title.split(' - ')[0] || '无标题'), 'info');
  };
  attachMenuBar(rec, [
    { label:'文件(F)', items:[
      { label:'新建(N)', action:function(){ ta.value=''; setWinTitle(rec,'无标题 - 记事本'); } },
      { label:'打开(O)…', action:function(){ ta.value = DEFAULT_README; setWinTitle(rec,'README.TXT - 记事本'); } },
      { label:'保存(S)', action:doSave },
      { label:'另存为(A)…', action:doSave },
      { sep:true },
      { label:'页面设置(U)…', disabled:true },
      { label:'打印(P)…', disabled:true },
      { sep:true },
      { label:'退出(X)', action:function(){ closeWindow(rec); } }
    ]},
    { label:'编辑(E)', items:[
      { label:'撤消(U)', action:function(){ ta.focus(); document.execCommand('undo'); } },
      { sep:true },
      { label:'剪切(T)', action:function(){ ta.focus(); document.execCommand('cut'); } },
      { label:'复制(C)', action:function(){ ta.focus(); document.execCommand('copy'); } },
      { label:'粘贴(P)', action:function(){ ta.focus(); document.execCommand('paste'); } },
      { label:'删除(L)', action:function(){ ta.focus(); document.execCommand('delete'); } },
      { sep:true },
      { label:'全选(A)', action:function(){ ta.focus(); ta.select(); } },
      { label:'时间/日期(D)', action:function(){
          var d = new Date();
          ta.value += d.getFullYear() + '年' + (d.getMonth()+1) + '月' + d.getDate() + '日 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
        } },
      { sep:true },
      { label:'自动换行(W)', action:function(){ ta.classList.toggle('wrap'); } },
      { label:'设置字体(F)…', action:function(){ msgBox('字体','当前字体：宋体 13 磅\n\n在此模拟环境中字体不可更改。','info'); } }
    ]},
    { label:'搜索(S)', items:[
      { label:'查找(F)…', action:function(){ findInNotepad(ta); } },
      { label:'查找下一个(N)', action:function(){ findInNotepad(ta); } }
    ]},
    { label:'帮助(H)', items:[
      { label:'帮助主题(H)', action:openHelp },
      { sep:true },
      { label:'关于记事本(A)', action:function(){ msgBox('关于记事本','Microsoft 记事本\n版本 4.10.1998\n\n支持自动换行和插入时间/日期。','info'); } }
    ]}
  ]);
  var content = el('div','content');
  content.style.cssText = 'background:#c0c0c0;display:flex;';
  ta = el('textarea','np-text');
  ta.spellcheck = false;
  ta.value = text || '';
  content.appendChild(ta);
  rec.body.appendChild(content);
  if(text) setWinTitle(rec, title + ' - 记事本');
  setTimeout(function(){ ta.focus(); }, 40);
  return rec;
}
function findInNotepad(ta){
  var q = prompt('查找内容：', '');
  if(!q) return;
  var i = ta.value.indexOf(q, ta.selectionEnd || 0);
  if(i < 0) i = ta.value.indexOf(q);
  if(i < 0){ sndError(); msgBox('记事本','找不到“' + q + '”','error'); return; }
  ta.focus(); ta.setSelectionRange(i, i + q.length);
}

/* ==================================================================
   13. 计算器
   ================================================================== */
function openCalc(){
  var rec = createWindow({ title:'计算器', icon:'calc', w:272, h:268, resizable:false, maximizable:false });
  attachMenuBar(rec, [
    { label:'编辑(E)', items:[
      { label:'复制(C)', action:function(){ msgBox('计算器','已复制结果到剪贴板。','info'); } },
      { label:'粘贴(P)', disabled:true }
    ]},
    { label:'查看(V)', items:[
      { label:'标准型(T)', disabled:true },
      { label:'科学型(S)', disabled:true },
      { sep:true },
      { label:'十进制(D)', disabled:true }
    ]},
    { label:'帮助(H)', items:[
      { label:'帮助主题(H)', action:openHelp },
      { sep:true },
      { label:'关于计算器(A)', action:function(){ msgBox('关于计算器','Microsoft 计算器\n版本 4.10.1998','info'); } }
    ]}
  ]);
  var content = el('div','content');
  content.style.cssText = 'background:#c0c0c0;display:flex;';
  var panel = el('div','calc');
  var disp = el('div','calc-disp','0.');
  panel.appendChild(disp);
  var grid = el('div','calc-grid');
  panel.appendChild(grid);
  content.appendChild(panel);
  rec.body.appendChild(content);

  var cur = '0', prev = null, op = null, fresh = true;
  function show(){
    var v = cur;
    if(v.length > 14) v = parseFloat(v).toPrecision(12);
    disp.textContent = v;
  }
  function digit(d){
    if(fresh){ cur=''; fresh=false; }
    if(cur === '0') cur = '';
    if(cur.replace('-','').replace('.','').length >= 14) return;
    cur += d; if(cur === '') cur = '0';
    show();
  }
  function dot(){
    if(fresh){ cur='0.'; fresh=false; show(); return; }
    if(cur.indexOf('.') < 0) cur += '.';
    show();
  }
  function calc(a,b,o){
    switch(o){ case '+': return a+b; case '-': return a-b; case '*': return a*b; case '/': return b===0?null:a/b; }
    return b;
  }
  function setOp(o){
    var v = parseFloat(cur);
    if(prev !== null && op && !fresh){
      var r = calc(prev, v, op);
      if(r === null){ err(); return; }
      prev = r;
    } else prev = v;
    op = o; fresh = true; cur = String(prev); show();
  }
  function equals(){
    if(op === null){ fresh = true; return; }
    var r = calc(prev, parseFloat(cur), op);
    if(r === null){ err(); return; }
    cur = String(r); prev = null; op = null; fresh = true; show();
  }
  function err(){ cur = '除数不能为零。'; fresh = true; show(); }

  var keys = [
    ['CE','red', function(){ cur='0'; fresh=true; show(); }],
    ['C','red', function(){ cur='0'; prev=null; op=null; fresh=true; show(); }],
    ['Back','red', function(){ cur = cur.length>1 ? cur.slice(0,-1) : '0'; show(); }],
    ['±','red', function(){ if(cur.charAt(0)==='-') cur=cur.slice(1); else if(cur!=='0') cur='-'+cur; show(); }],
    ['√','blue', function(){ var v=parseFloat(cur); if(v<0){ err(); return; } cur=String(Math.sqrt(v)); fresh=true; show(); }],
    ['7','', function(){ digit('7'); }], ['8','', function(){ digit('8'); }], ['9','', function(){ digit('9'); }],
    ['/','blue', function(){ setOp('/'); }], ['%','blue', function(){ cur=String(parseFloat(cur)/100); fresh=true; show(); }],
    ['4','', function(){ digit('4'); }], ['5','', function(){ digit('5'); }], ['6','', function(){ digit('6'); }],
    ['*','blue', function(){ setOp('*'); }], ['1/x','blue', function(){ var v=parseFloat(cur); if(v===0){ err(); return; } cur=String(1/v); fresh=true; show(); }],
    ['1','', function(){ digit('1'); }], ['2','', function(){ digit('2'); }], ['3','', function(){ digit('3'); }],
    ['-','blue', function(){ setOp('-'); }], ['=','blue', equals],
    ['0','', function(){ digit('0'); }], ['.','', dot], ['+','blue', function(){ setOp('+'); }]
  ];
  for(var i=0;i<keys.length;i++){
    (function(k){
      var b = el('button', k[1], k[0]);
      b.addEventListener('click', function(){ sndClick(); k[2](); });
      grid.appendChild(b);
    })(keys[i]);
  }
  if(grid.children[20]) grid.children[20].style.gridColumn = 'span 2';
  show();
  return rec;
}

/* ==================================================================
   14. 画图
   ================================================================== */
function openPaint(){
  var rec = createWindow({ title:'未命名 - 画图', icon:'paint', w:600, h:460 });
  var W = 440, H = 300;
  attachMenuBar(rec, [
    { label:'文件(F)', items:[
      { label:'新建(N)', action:function(){ clearCanvas(); } },
      { label:'打开(O)…', action:function(){ msgBox('画图','无法打开文件：没有可用的位图文件。','error'); } },
      { label:'保存(S)', action:function(){ sndDing(); msgBox('画图','图像已保存为\nC:\\我的文档\\未命名.bmp','info'); } },
      { sep:true },
      { label:'退出(X)', action:function(){ closeWindow(rec); } }
    ]},
    { label:'编辑(E)', items:[
      { label:'撤消(U)', action:function(){ msgBox('画图','无法撤消：绘图操作不可恢复。','info'); } },
      { label:'剪切(T)', disabled:true },
      { label:'复制(C)', disabled:true }
    ]},
    { label:'查看(V)', items:[
      { label:'工具箱(T)', disabled:true },
      { label:'颜料盒(C)', disabled:true },
      { sep:true },
      { label:'缩放(Z)', sub:[{ label:'常规尺寸', disabled:true }] }
    ]},
    { label:'图像(I)', items:[
      { label:'清除图像(C)', action:function(){ clearCanvas(); } },
      { label:'翻转/旋转(F)…', disabled:true },
      { label:'拉伸/扭曲(S)…', disabled:true },
      { label:'反色(I)', disabled:true }
    ]},
    { label:'帮助(H)', items:[
      { label:'帮助主题(H)', action:openHelp },
      { sep:true },
      { label:'关于画图(A)', action:function(){ msgBox('关于画图','Microsoft 画图\n版本 4.10.1998','info'); } }
    ]}
  ]);
  var wrap = el('div','paint-wrap');
  var side = el('div','paint-side');
  var tools = el('div','paint-tools');
  var colors = el('div','paint-colors');
  side.appendChild(tools); side.appendChild(colors);
  var area = el('div','paint-canvas-area');
  var canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  canvas.id = 'paintCanvas';
  area.appendChild(canvas);
  wrap.appendChild(side); wrap.appendChild(area);
  rec.body.appendChild(wrap);

  var ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0,0,W,H);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  var tool = 'pencil', color = '#000000', size = 1;
  var down = false, last = null;

  var TOOLS = [
    ['✎','pencil','铅笔'], ['◍','brush','刷子'], ['▱','eraser','橡皮'],
    ['／','line','直线'], ['▭','rect','矩形'], ['◯','ellipse','椭圆'],
    ['▨','fill','用颜色填充'], ['✳','spray','喷枪']
  ];
  for(var i=0;i<TOOLS.length;i++){
    (function(t){
      var b = el('div','ptool' + (i===0 ? ' sel' : ''), t[0]);
      b.title = t[2];
      b.addEventListener('click', function(){
        tool = t[1]; sndClick();
        var all = tools.querySelectorAll('.ptool');
        for(var j=0;j<all.length;j++) all[j].classList.remove('sel');
        b.classList.add('sel');
      });
      tools.appendChild(b);
    })(TOOLS[i]);
  }
  var PALETTE = ['#000000','#808080','#800000','#808000','#008000','#008080','#000080','#800080',
                 '#808040','#004040','#0080ff','#004080','#8000ff','#804000','#ffffff','#c0c0c0',
                 '#ff0000','#ffff00','#00ff00','#00ffff','#0000ff','#ff00ff','#ffff80','#00ff80',
                 '#80ffff','#8080ff','#ff0080','#ff8040'];
  for(var k=0;k<PALETTE.length;k++){
    (function(c){
      var s = el('div','pcolor');
      s.style.background = c; s.title = c;
      s.addEventListener('click', function(){ color = c; sndClick(); });
      colors.appendChild(s);
    })(PALETTE[k]);
  }
  function pos(e){
    var r = canvas.getBoundingClientRect();
    return { x: Math.round(e.clientX - r.left), y: Math.round(e.clientY - r.top) };
  }
  function floodFill(sx, sy, hex){
    var img = ctx.getImageData(0,0,W,H), d = img.data;
    var idx = (sy*W + sx)*4;
    var target = [d[idx], d[idx+1], d[idx+2], d[idx+3]];
    var r = parseInt(hex.substr(1,2),16), g = parseInt(hex.substr(3,2),16), b = parseInt(hex.substr(5,2),16);
    if(target[0]===r && target[1]===g && target[2]===b) return;
    var stack = [sy*W+sx], seen = {};
    while(stack.length){
      var p = stack.pop();
      if(seen[p]) continue; seen[p] = 1;
      var i2 = p*4;
      if(d[i2]!==target[0] || d[i2+1]!==target[1] || d[i2+2]!==target[2]) continue;
      d[i2]=r; d[i2+1]=g; d[i2+2]=b; d[i2+3]=255;
      var x = p % W, y = (p - x)/W;
      if(x>0) stack.push(p-1);
      if(x<W-1) stack.push(p+1);
      if(y>0) stack.push(p-W);
      if(y<H-1) stack.push(p+W);
    }
    ctx.putImageData(img,0,0);
  }
  function begin(e){
    down = true;
    last = pos(e);
    if(e.button !== 0) return;
    if(tool === 'fill'){ floodFill(last.x, last.y, color); down = false; return; }
    if(tool === 'spray'){ spray(last); return; }
    if(tool !== 'rect' && tool !== 'ellipse' && tool !== 'line'){
      ctx.beginPath();
      ctx.strokeStyle = tool === 'eraser' ? '#ffffff' : color;
      ctx.lineWidth = tool === 'brush' ? 6 : (tool === 'eraser' ? 14 : size);
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(last.x + 0.01, last.y + 0.01);
      ctx.stroke();
    }
  }
  function spray(p){
    for(var i=0;i<28;i++){
      var a = Math.random()*Math.PI*2, r2 = Math.random()*9;
      ctx.fillStyle = color;
      ctx.fillRect(p.x + Math.cos(a)*r2, p.y + Math.sin(a)*r2, 1, 1);
    }
  }
  function move(e){
    if(!down) return;
    var p = pos(e);
    if(tool === 'spray'){ spray(p); return; }
    if(tool === 'rect' || tool === 'ellipse' || tool === 'line') return;
    ctx.strokeStyle = tool === 'eraser' ? '#ffffff' : color;
    ctx.lineWidth = tool === 'brush' ? 6 : (tool === 'eraser' ? 14 : size);
    ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.lineTo(p.x, p.y); ctx.stroke();
    last = p;
  }
  function end(e){
    if(!down) return;
    down = false;
    var p = pos(e);
    ctx.strokeStyle = color; ctx.lineWidth = 1;
    if(tool === 'line'){ ctx.beginPath(); ctx.moveTo(last.x,last.y); ctx.lineTo(p.x,p.y); ctx.stroke(); }
    if(tool === 'rect'){ ctx.strokeRect(last.x, last.y, p.x-last.x, p.y-last.y); }
    if(tool === 'ellipse'){
      var rx = Math.abs(p.x-last.x)/2, ry = Math.abs(p.y-last.y)/2;
      ctx.beginPath();
      ctx.ellipse(Math.min(last.x,p.x)+rx, Math.min(last.y,p.y)+ry, rx, ry, 0, 0, Math.PI*2);
      ctx.stroke();
    }
  }
  canvas.addEventListener('pointerdown', begin);
  canvas.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
  function clearCanvas(){
    ctx.fillStyle = '#fff'; ctx.fillRect(0,0,W,H); sndClick();
  }
  rec.onClose = function(){ window.removeEventListener('pointerup', end); };
  return rec;
}

/* ==================================================================
   15. 扫雷
   ================================================================== */
function openMinesweeper(){
  var rec = createWindow({ title:'扫雷', icon:'mine', w:228, h:300, resizable:false, maximizable:false });
  var level = 'beginner';
  var R = 9, C = 9, MINES = 10;
  attachMenuBar(rec, [
    { label:'游戏(G)', items:[
      { label:'开局(N)', action:function(){ reset(R,C,MINES); } },
      { sep:true },
      { label:'初级(B)', action:function(){ level='beginner'; applyLevel(9,9,10); } },
      { label:'中级(I)', action:function(){ level='intermediate'; applyLevel(16,16,40); } },
      { label:'高级(E)', action:function(){ level='expert'; applyLevel(16,30,99); } },
      { sep:true },
      { label:'退出(X)', action:function(){ closeWindow(rec); } }
    ]},
    { label:'帮助(H)', items:[
      { label:'玩法(H)', action:function(){ msgBox('扫雷','左键单击翻开方块；\n右键单击标记地雷。\n\n数字表示周围八个方块中的地雷数量。\n翻开所有非地雷方块即获胜。','info'); } },
      { sep:true },
      { label:'关于扫雷(A)', action:function(){ msgBox('关于扫雷','扫雷\n版本 4.10.1998','info'); } }
    ]}
  ]);
  var content = el('div','content');
  content.style.cssText = 'background:#c0c0c0;display:flex;overflow:auto;';
  var panel = el('div','mine-wrap');
  var top = el('div','mine-top');
  var minesLed = el('div','led','010');
  var smiley = el('button','smiley','☺');
  var timeLed = el('div','led','000');
  top.appendChild(minesLed); top.appendChild(smiley); top.appendChild(timeLed);
  var grid = el('div','mine-grid');
  panel.appendChild(top); panel.appendChild(grid);
  content.appendChild(panel);
  rec.body.appendChild(content);

  var cells = [], data = [], open = [], flag = [];
  var started = false, over = false, flagsUsed = 0, seconds = 0, opened = 0, timerId = null;

  function pad3(n){ if(n<0) n = -n; var s = String(n); while(s.length<3) s='0'+s; return s; }
  function applyLevel(r,c,m){
    R=r; C=c; MINES=m;
    var w = 220, h = 250 + R*16 + (R>10?0:0);
    rec.el.style.width = Math.max(220, C*16 + 40) + 'px';
    rec.el.style.height = Math.min(winlayer.clientHeight-10, 150 + R*16) + 'px';
    reset(R,C,MINES);
  }
  function reset(r,c,m){
    R=r; C=c; MINES=m;
    cells=[]; data=[]; open=[]; flag=[];
    started=false; over=false; flagsUsed=0; seconds=0; opened=0;
    if(timerId){ clearInterval(timerId); timerId=null; }
    timeLed.textContent='000'; minesLed.textContent = pad3(MINES);
    smiley.textContent = '☺';
    grid.innerHTML='';
    grid.style.gridTemplateColumns = 'repeat('+C+',16px)';
    for(var i=0;i<R*C;i++){
      data.push(0); open.push(false); flag.push(false);
      var cell = el('div','mcell');
      (function(idx, node){
        node.addEventListener('mousedown', function(e){
          if(over) return;
          if(e.button === 2) return;
          smiley.textContent = '◕';
        });
        node.addEventListener('mouseup', function(e){
          if(over) return;
          smiley.textContent = '☺';
          if(e.button === 2){ toggleFlag(idx); return; }
          reveal(idx);
        });
        node.addEventListener('contextmenu', function(e){ e.preventDefault(); });
      })(i, cell);
      grid.appendChild(cell);
      cells.push(cell);
    }
    smiley.textContent = '☺';
  }
  function neighbors(i){
    var r = Math.floor(i/C), c = i%C, out=[];
    for(var dr=-1;dr<=1;dr++) for(var dc=-1;dc<=1;dc++){
      if(!dr && !dc) continue;
      var nr=r+dr, nc=c+dc;
      if(nr>=0&&nr<R&&nc>=0&&nc<C) out.push(nr*C+nc);
    }
    return out;
  }
  function plant(safe){
    var ex = {}; ex[safe]=1;
    var nb = neighbors(safe); for(var i=0;i<nb.length;i++) ex[nb[i]]=1;
    var pool=[]; for(var j=0;j<R*C;j++) if(!ex[j]) pool.push(j);
    for(var k=pool.length-1;k>0;k--){ var t=Math.floor(Math.random()*(k+1)); var tmp=pool[k]; pool[k]=pool[t]; pool[t]=tmp; }
    for(var m=0;m<MINES && m<pool.length;m++) data[pool[m]]=-1;
    for(var q=0;q<R*C;q++){
      if(data[q]===-1) continue;
      var cnt=0, nn=neighbors(q);
      for(var z=0;z<nn.length;z++) if(data[nn[z]]===-1) cnt++;
      data[q]=cnt;
    }
  }
  function startTimer(){
    if(timerId) return;
    timerId = setInterval(function(){
      seconds++; if(seconds>999) seconds=999;
      timeLed.textContent = pad3(seconds);
    },1000);
  }
  var COLORS = ['','#0000ff','#008000','#d00000','#000080','#800000','#008080','#000000','#808080'];
  function draw(i){
    var n = cells[i];
    if(open[i]){
      n.classList.add('open');
      if(data[i] === -1){ n.textContent = '✹'; n.style.color = '#000'; }
      else if(data[i] === 0){ n.textContent = ''; }
      else { n.textContent = data[i]; n.style.color = COLORS[data[i]] || '#000'; }
    } else {
      n.classList.remove('open');
      n.textContent = flag[i] ? '⚑' : '';
      n.style.color = flag[i] ? '#d00000' : '';
    }
  }
  function reveal(i){
    if(over || open[i] || flag[i]) return;
    if(!started){ started=true; plant(i); startTimer(); }
    open[i]=true; opened++; draw(i);
    if(data[i] === -1){ over=true; boom(i); return; }
    if(data[i] === 0){
      var st=[i];
      while(st.length){
        var cur = st.pop(), nb = neighbors(cur);
        for(var k=0;k<nb.length;k++){
          var j = nb[k];
          if(!open[j] && !flag[j]){
            open[j]=true; opened++; draw(j);
            if(data[j]===0) st.push(j);
          }
        }
      }
    }
    if(opened >= R*C - MINES) win();
  }
  function boom(i){
    smiley.textContent = '☹';
    cells[i].style.background = '#f00';
    if(timerId){ clearInterval(timerId); timerId=null; }
    sndError();
    for(var k=0;k<R*C;k++) if(data[k]===-1 && !flag[k]){ open[k]=true; draw(k); }
    setTimeout(function(){ msgBox('扫雷','很遗憾，您踩到了地雷。\n\n再来一局吧！','error'); }, 220);
  }
  function win(){
    over = true;
    smiley.textContent = '😎';
    if(timerId){ clearInterval(timerId); timerId=null; }
    sndDing();
    msgBox('扫雷','恭喜！您用了 ' + seconds + ' 秒扫清了雷区。','info');
  }
  function toggleFlag(i){
    if(over || open[i]) return;
    flag[i] = !flag[i];
    flagsUsed += flag[i] ? 1 : -1;
    minesLed.textContent = pad3(MINES - flagsUsed);
    draw(i); sndClick();
  }
  smiley.addEventListener('click', function(){ sndClick(); reset(R,C,MINES); });
  reset(9,9,10);
  rec.onClose = function(){ if(timerId) clearInterval(timerId); };
  return rec;
}

/* ==================================================================
   16. 纸牌
   ================================================================== */
function openSolitaire(){
  var rec = createWindow({ title:'纸牌', icon:'cards', w:660, h:500 });
  attachMenuBar(rec, [
    { label:'游戏(G)', items:[
      { label:'发牌(D)', action:function(){ deal(); } },
      { label:'撤消(U)', action:function(){ undo(); } },
      { sep:true },
      { label:'退出(X)', action:function(){ closeWindow(rec); } }
    ]},
    { label:'帮助(H)', items:[
      { label:'玩法(H)', action:function(){ msgBox('纸牌','目标：把四种花色的牌按 A 到 K 的顺序\n分别移到右上角的四个接牌位上。\n\n单击牌堆发牌；单击一张牌可自动移到\n可放的位置。','info'); } },
      { sep:true },
      { label:'关于纸牌(A)', action:function(){ msgBox('关于纸牌','纸牌\n版本 4.10.1998','info'); } }
    ]}
  ]);
  var content = el('div','content');
  content.style.cssText = 'background:#008000;display:flex;overflow:hidden;';
  var board = el('div','sol');
  content.appendChild(board);
  rec.body.appendChild(content);

  var SUITS = ['♠','♥','♦','♣'];
  var RANKS = ['','A','2','3','4','5','6','7','8','9','10','J','Q','K'];
  var stock = [], waste = [], found = [[],[],[],[]], tab = [[],[],[],[],[],[],[]];
  var history = [];

  function isRed(c){ return c.s === 1 || c.s === 2; }
  function deal(){
    var deck = [];
    for(var s=0;s<4;s++) for(var r=1;r<=13;r++) deck.push({r:r,s:s,up:false});
    for(var i=deck.length-1;i>0;i--){ var j=Math.floor(Math.random()*(i+1)); var t=deck[i]; deck[i]=deck[j]; deck[j]=t; }
    tab = [[],[],[],[],[],[],[]];
    found = [[],[],[],[]];
    waste = []; stock = []; history = [];
    for(var col=0;col<7;col++){
      for(var k=0;k<=col;k++){
        var c = deck.pop();
        c.up = (k === col);
        tab[col].push(c);
      }
    }
    stock = deck;
    render();
  }
  function snapshot(){
    history.push(JSON.stringify({stock:stock,waste:waste,found:found,tab:tab}));
    if(history.length > 40) history.shift();
  }
  function undo(){
    if(!history.length){ sndError(); return; }
    var s = JSON.parse(history.pop());
    stock = s.stock; waste = s.waste; found = s.found; tab = s.tab;
    render();
  }
  function canPlaceOnTab(card, dest){
    if(!dest.length) return card.r === 13;
    var top = dest[dest.length-1];
    if(!top.up) return false;
    return top.r === card.r + 1 && isRed(top) !== isRed(card);
  }
  function canPlaceOnFound(card, fi){
    var f = found[fi];
    if(!f.length) return card.r === 1;
    var top = f[f.length-1];
    return top.s === card.s && top.r === card.r - 1;
  }
  function tryFoundation(card, fromPile, fromIdx){
    for(var i=0;i<4;i++){
      if(canPlaceOnFound(card, i)){
        snapshot();
        var pile = fromPile === 'waste' ? waste : tab[fromIdx];
        var moving = pile.splice(pile.indexOf(card));
        for(var k=0;k<moving.length;k++) found[i].push(moving[k]);
        if(fromPile === 'tab' && pile.length) pile[pile.length-1].up = true;
        sndClick(); render(); checkWin();
        return true;
      }
    }
    return false;
  }
  function tryTableau(card, fromPile, fromIdx){
    for(var i=0;i<7;i++){
      if(fromPile === 'tab' && i === fromIdx) continue;
      if(canPlaceOnTab(card, tab[i])){
        snapshot();
        var pile = fromPile === 'waste' ? waste : tab[fromIdx];
        var idx = pile.indexOf(card);
        var moving = pile.splice(idx);
        if(fromPile === 'tab' && pile.length) pile[pile.length-1].up = true;
        for(var k=0;k<moving.length;k++) tab[i].push(moving[k]);
        sndClick(); render();
        return true;
      }
    }
    return false;
  }
  function clickCard(card, fromPile, fromIdx){
    if(!card.up) return;
    if(tryFoundation(card, fromPile, fromIdx)) return;
    if(tryTableau(card, fromPile, fromIdx)) return;
    sndError();
  }
  function checkWin(){
    var n = 0;
    for(var i=0;i<4;i++) n += found[i].length;
    if(n === 52){ sndDing(); setTimeout(function(){ msgBox('纸牌','恭喜，您赢了！','info'); }, 200); }
  }
  function cardEl(card, x, y, z, onClick){
    var d = el('div','card ' + (isRed(card) ? 'red' : 'black') + (card.up ? '' : ' back'));
    d.style.left = x+'px'; d.style.top = y+'px'; d.style.zIndex = z;
    if(card.up){
      d.innerHTML = '<div class="corner">' + RANKS[card.r] + '<br>' + SUITS[card.s] + '</div>' +
                    '<div class="pip">' + SUITS[card.s] + '</div>' +
                    '<div class="corner b">' + RANKS[card.r] + '<br>' + SUITS[card.s] + '</div>';
    }
    d.addEventListener('click', function(e){ e.stopPropagation(); onClick(); });
    return d;
  }
  function render(){
    board.innerHTML = '';
    var W = board.clientWidth || 620;
    var colW = 78, topY = 14, tabY = 132, step = 22;

    /* 牌堆 */
    if(stock.length){
      var s = cardEl({r:1,s:0,up:false}, 12, topY, 10, function(){
        snapshot();
        var c = stock.pop(); c.up = true; waste.push(c);
        sndClick(); render();
      });
      board.appendChild(s);
    } else {
      var empty = el('div','card back');
      empty.style.cssText += ';left:12px;top:'+topY+'px;opacity:.45;';
      empty.addEventListener('click', function(){
        snapshot();
        while(waste.length){ var c = waste.pop(); c.up = false; stock.push(c); }
        sndClick(); render();
      });
      board.appendChild(empty);
    }
    /* 废牌堆 */
    for(var i=0;i<waste.length;i++){
      var c2 = waste[i];
      if(i < waste.length - 1 && i < waste.length - 3) continue;
      var off = (i - Math.max(0, waste.length-3)) * 10;
      (function(card, off2){
        board.appendChild(cardEl(card, 94 + off2, topY, 10 + i, function(){
          clickCard(card, 'waste', -1);
        }));
      })(c2, off);
    }
    /* 接牌位 */
    for(var f=0;f<4;f++){
      var fx = W - 4*(colW+4) - 8 + f*(colW+4);
      var fTop = found[f][found[f].length-1];
      if(fTop){
        board.appendChild(cardEl(fTop, fx, topY, 10, function(){ sndClick(); }));
      } else {
        var slot = el('div');
        slot.style.cssText = 'position:absolute;left:'+fx+'px;top:'+topY+'px;width:71px;height:96px;border:1px solid rgba(255,255,255,.5);border-radius:4px;';
        board.appendChild(slot);
      }
    }
    /* 桌面牌列 */
    for(var t=0;t<7;t++){
      var x = 12 + t*(colW+2);
      if(!tab[t].length){
        var slot2 = el('div');
        slot2.style.cssText = 'position:absolute;left:'+x+'px;top:'+tabY+'px;width:71px;height:96px;border:1px solid rgba(255,255,255,.5);border-radius:4px;';
        board.appendChild(slot2);
        continue;
      }
      for(var j=0;j<tab[t].length;j++){
        (function(card, y, pileIdx, idx){
          var node = cardEl(card, x, y, 20 + idx, function(){
            clickCard(card, 'tab', pileIdx);
          });
          board.appendChild(node);
        })(tab[t][j], tabY + j*step, t, j);
      }
    }
  }
  board.addEventListener('click', function(){ /* 空白处 */ });

  var ro = new ResizeObserver(function(){ render(); });
  ro.observe(board);
  deal();
  rec.onClose = function(){ ro.disconnect(); };
  return rec;
}

/* ==================================================================
   17. 写字板
   ================================================================== */
function openWordpad(){
  var rec = createWindow({ title:'文档 - 写字板', icon:'doc', w:560, h:420 });
  var editor;
  attachMenuBar(rec, [
    { label:'文件(F)', items:[
      { label:'新建(N)', action:function(){ editor.innerHTML=''; } },
      { label:'保存(S)', action:function(){ sndDing(); msgBox('写字板','文档已保存。','info'); } },
      { sep:true },
      { label:'退出(X)', action:function(){ closeWindow(rec); } }
    ]},
    { label:'编辑(E)', items:[
      { label:'撤消(U)', action:function(){ document.execCommand('undo'); } },
      { label:'剪切(T)', action:function(){ document.execCommand('cut'); } },
      { label:'复制(C)', action:function(){ document.execCommand('copy'); } },
      { label:'粘贴(P)', action:function(){ document.execCommand('paste'); } },
      { label:'全选(A)', action:function(){ document.execCommand('selectAll'); } }
    ]},
    { label:'插入(I)', items:[
      { label:'日期和时间(D)…', action:function(){ editor.innerHTML += new Date().toLocaleString(); } }
    ]},
    { label:'格式(O)', items:[
      { label:'字体(F)…', disabled:true },
      { label:'项目符号(B)', action:function(){ document.execCommand('insertUnorderedList'); } }
    ]},
    { label:'帮助(H)', items:[
      { label:'关于写字板(A)', action:function(){ msgBox('关于写字板','写字板\n版本 4.10.1998','info'); } }
    ]}
  ]);
  var bar = el('div');
  bar.style.cssText = 'display:flex;gap:2px;padding:3px;border-bottom:1px solid #808080;';
  var cmds = [['B','bold','粗体'],['I','italic','斜体'],['U','underline','下划线']];
  for(var i=0;i<cmds.length;i++){
    (function(c){
      var b = el('button','btn98', c[0]);
      b.style.cssText = 'min-width:26px;width:26px;padding:0;font-weight:' + (c[1]==='bold'?'bold':'normal') + ';font-style:' + (c[1]==='italic'?'italic':'normal') + ';';
      b.title = c[2];
      b.addEventListener('click', function(){ document.execCommand(c[1]); });
      bar.appendChild(b);
    })(cmds[i]);
  }
  var content = el('div','content');
  content.style.cssText = 'background:#c0c0c0;display:flex;flex-direction:column;';
  content.appendChild(bar);
  editor = el('div');
  editor.contentEditable = 'true';
  editor.style.cssText = 'flex:1;background:#fff;padding:10px;overflow:auto;font-size:13px;line-height:1.8;outline:0;';
  editor.innerHTML = '<div style="text-align:center;font-size:18px;font-weight:bold;margin-bottom:14px">欢迎使用写字板</div>' +
    '<div>这是 Windows 98 附带的写字板。您可以在这里输入文字，并用上方的按钮设置粗体、斜体和下划线。</div>';
  content.appendChild(editor);
  rec.body.appendChild(content);
  return rec;
}/* ==================================================================
   18. 文件系统模型
   ================================================================== */
function D(name, children, icon){ return { name:name, type:'dir', icon:icon || 'folder', children: children || [] }; }
function F(name, size, content){ return { name:name, type:'file', size:size || '1 KB', content: content || '' }; }

var FS_C = D('本地磁盘 (C:)', [
  D('我的文档', [
    D('我的图片', [ F('蓝天白云.bmp','126 KB'), F('Windows 标志.bmp','88 KB') ]),
    F('README.TXT','3 KB', '欢迎使用 Windows 98。\r\n双击此文件可用记事本打开。'),
    F('工作报告.TXT','1 KB', '本周工作总结\r\n\r\n1. 完成桌面系统的安装与配置；\r\n2. 整理了硬盘上的无用文件；\r\n3. 研究了一下注册表的用途。')
  ]),
  D('Program Files', [
    D('Internet Explorer', [ F('IEXPLORE.EXE','2,240 KB'), F('README.TXT','2 KB','Internet Explorer 4.0') ]),
    D('Outlook Express', [ F('MSIMN.EXE','1,680 KB') ]),
    D('附件', [ F('NOTEPAD.EXE','69 KB'), F('CALC.EXE','90 KB'), F('MSPAINT.EXE','336 KB'), F('WORDPAD.EXE','180 KB') ]),
    D('游戏', [ F('WINMINE.EXE','119 KB'), F('SOL.EXE','171 KB'), F('FREECELL.EXE','135 KB') ]),
    D('Common Files', [])
  ]),
  D('Windows', [
    D('系统', [ F('KERNEL32.DLL','482 KB'), F('USER32.DLL','546 KB'), F('GDI32.DLL','265 KB'), F('SHELL32.DLL','1,382 KB') ]),
    D('桌面', [ F('我的电脑.LNK','1 KB'), F('回收站.LNK','1 KB') ]),
    D('开始菜单', [ D('程序', [ D('附件', []), D('启动', []) ]) ]),
    D('临时', []),
    F('NOTEPAD.EXE','69 KB'),
    F('WIN.INI','2 KB', '[windows]\r\nload=\r\nrun=\r\ndoubleclick=1'),
    F('SYSTEM.INI','2 KB', '[boot]\r\nshell=explorer.exe'),
    F('WIN.COM','26 KB')
  ]),
  D('备份', []),
  F('AUTOEXEC.BAT','0 KB', '@ECHO OFF\r\nPROMPT $p$g\r\nSET PATH=C:\\WINDOWS;C:\\WINDOWS\\COMMAND'),
  F('CONFIG.SYS','0 KB', 'DEVICE=C:\\WINDOWS\\HIMEM.SYS\r\nFILES=40\r\nBUFFERS=20'),
  F('MSDOS.SYS','0 KB', '[Paths]\r\nWinDir=C:\\WINDOWS\r\n')
], 'drive');

var FS_D = D('本地磁盘 (D:)', [
  D('安装程序', [ F('SETUP.EXE','1,120 KB'), F('SETUP.TXT','6 KB','安装说明：运行 SETUP.EXE 开始安装。') ]),
  D('备份', [ F('系统备份.REG','12 KB'), F('桌面备份.ZIP','1,420 KB') ]),
  F('SETUP.LOG','24 KB','安装日志：安装成功完成。')
], 'drive');

var FS_A = D('3.5 软盘 (A:)', [], 'floppy');

var FS_ROOT = D('我的电脑', [
  FS_A, FS_C, FS_D,
  D('控制面板', [
    F('显示'), F('日期/时间'), F('鼠标'), F('键盘'), F('声音'), F('系统'),
    F('添加/删除程序'), F('网络'), F('用户'), F('打印机')
  ], 'cpanel')
], 'computer');

FS_A.drive = 'A:'; FS_C.drive = 'C:'; FS_D.drive = 'D:';

function splitPath(p){
  p = String(p).replace(/\//g,'\\');
  return p.split('\\').filter(function(s){ return s !== ''; });
}
function getNode(path){
  var parts = splitPath(path);
  if(!parts.length) return FS_ROOT;
  var cur = FS_ROOT;
  if(/^[A-Za-z]:$/.test(parts[0])){
    var letter = parts[0].toUpperCase();
    var found = null;
    for(var d=0;d<FS_ROOT.children.length;d++){
      if(FS_ROOT.children[d].drive === letter) { found = FS_ROOT.children[d]; break; }
    }
    if(!found) return null;
    cur = found;
    parts = parts.slice(1);
  }
  for(var i=0;i<parts.length;i++){
    var hit = null;
    for(var j=0;j<cur.children.length;j++){
      if(cur.children[j].name === parts[i]){ hit = cur.children[j]; break; }
    }
    if(!hit) return null;
    cur = hit;
  }
  return cur;
}
function parentPath(path){
  var parts = splitPath(path);
  if(parts.length <= 1) return '';
  parts.pop();
  return parts.join('\\');
}
function childPath(path, name){
  var parts = splitPath(path);
  parts.push(name);
  return parts.join('\\');
}
function findNodeByName(name, node){
  node = node || FS_ROOT;
  for(var i=0;i<node.children.length;i++){
    var c = node.children[i];
    if(c.name === name) return c;
    if(c.type === 'dir'){
      var r = findNodeByName(name, c);
      if(r) return r;
    }
  }
  return null;
}
function fileIcon(node){
  if(node.type === 'dir') return node.icon || 'folder';
  var n = node.name.toUpperCase();
  if(/\.TXT$|\.INI$|\.LOG$|\.BAT$|\.SYS$|\.REG$/.test(n)) return 'doc';
  if(/\.EXE$/.test(n)) return 'settings';
  if(/\.BMP$/.test(n)) return 'paint';
  if(/\.LNK$/.test(n)) return 'doc';
  if(/\.ZIP$/.test(n)) return 'folder';
  return 'doc';
}
function openFileNode(node, path){
  var n = node.name.toUpperCase();
  if(/NOTEPAD\.EXE/.test(n)){ openNotepad(); return; }
  if(/CALC\.EXE/.test(n)){ openCalc(); return; }
  if(/MSPAINT\.EXE/.test(n)){ openPaint(); return; }
  if(/WORDPAD\.EXE/.test(n)){ openWordpad(); return; }
  if(/WINMINE\.EXE/.test(n)){ openMinesweeper(); return; }
  if(/SOL\.EXE/.test(n)){ openSolitaire(); return; }
  if(/IEXPLORE\.EXE/.test(n)){ openIE(); return; }
  if(/MSIMN\.EXE/.test(n)){ openOutlook(); return; }
  if(/SETUP\.EXE/.test(n)){ msgBox('安装程序','此程序需要重新启动计算机才能运行。\n\n请插入 Windows 98 安装光盘。','info'); return; }
  if(/\.TXT$|\.INI$|\.BAT$|\.SYS$|\.LOG$|\.REG$/.test(n)){ openNotepad(node.name, node.content || ''); return; }
  if(/\.BMP$/.test(n)){ openPaint(); return; }
  msgBox('Windows', '无法打开“' + node.name + '”。\n\nWindows 找不到打开该文件所需的程序。', 'error');
}

/* ==================================================================
   19. 资源管理器
   ================================================================== */
function openExplorer(startPath){
  var path = startPath || '';
  var hist = [path], hpos = 0;
  var rec = createWindow({ title:'浏览 - ' + (path || '我的电脑'), icon:'folderopen', w:660, h:440 });

  var btns = {
    back:null, fwd:null, up:null
  };
  attachMenuBar(rec, [
    { label:'文件(F)', items:[
      { label:'新建(N)', sub:[
        { label:'文件夹(F)', icon:'folder', action:function(){ createFolderHere(); } },
        { label:'文本文档(T)', icon:'doc', action:function(){ openNotepad('新建文本文档.txt',''); } }
      ]},
      { label:'删除(D)', action:function(){ msgBox('资源管理器','若要删除文件，请先选中它。','info'); } },
      { label:'重命名(M)', disabled:true },
      { label:'属性(R)', action:function(){ openProperties(); } },
      { sep:true },
      { label:'关闭(C)', action:function(){ closeWindow(rec); } }
    ]},
    { label:'编辑(E)', items:[
      { label:'撤消(U)', disabled:true },
      { label:'剪切(T)', disabled:true },
      { label:'复制(C)', disabled:true },
      { label:'粘贴(P)', disabled:true },
      { sep:true },
      { label:'全部选定(A)', action:function(){ selectAllFiles(); } }
    ]},
    { label:'查看(V)', items:[
      { label:'大图标(G)', disabled:true },
      { label:'小图标(M)', disabled:true },
      { label:'列表(L)', disabled:true },
      { label:'详细资料(D)', disabled:true },
      { sep:true },
      { label:'刷新(R)', action:function(){ navigate(path, true); } }
    ]},
    { label:'转到(G)', items:[
      { label:'后退(B)', action:function(){ goBack(); } },
      { label:'前进(F)', action:function(){ goForward(); } },
      { label:'向上一级(U)', action:function(){ goUp(); } },
      { sep:true },
      { label:'主页(H)', action:function(){ navigate(''); } }
    ]},
    { label:'帮助(H)', items:[
      { label:'帮助主题(H)', action:openHelp },
      { sep:true },
      { label:'关于 Windows(A)', action:openAbout }
    ]}
  ]);

  var wrap = el('div','exp');
  var bar = el('div','exp-bar');
  var bBack = button('后退', function(){ goBack(); }, 46);
  var bFwd  = button('前进', function(){ goForward(); }, 46);
  var bUp   = button('向上', function(){ goUp(); }, 46);
  var addr = el('div','exp-addr');
  bar.appendChild(bBack); bar.appendChild(bFwd); bar.appendChild(bUp);
  bar.appendChild(el('span','lbl','地址(D)：'));
  bar.appendChild(addr);
  wrap.appendChild(bar);

  var main = el('div','exp-main');
  var tree = el('div','exp-tree');
  var files = el('div','exp-files');
  main.appendChild(tree); main.appendChild(files);
  wrap.appendChild(main);

  var status = el('div','statusbar');
  var sp1 = el('div','sp',''); sp1.style.flex = '1';
  var sp2 = el('div','sp','我的电脑'); sp2.style.width = '140px';
  status.appendChild(sp1); status.appendChild(sp2);
  rec.body.appendChild(wrap);
  rec.body.appendChild(status);

  function buildTree(){
    tree.innerHTML = '';
    function addNode(node, p, depth, expanded){
      var row = el('div','tnode' + (p === path ? ' sel' : ''));
      row.style.paddingLeft = (3 + depth*12) + 'px';
      var hasKids = node.type !== 'file' && node.children && node.children.length;
      row.innerHTML = '<span class="tw">' + (hasKids ? '⊞' : '') + '</span>' +
        '<span style="width:16px;height:16px;display:inline-block">' + ICON(fileIcon(node)) + '</span>' +
        '<span>' + esc(node.name) + '</span>';
      row.addEventListener('click', function(){ navigate(p); });
      tree.appendChild(row);
      if(hasKids && expanded && depth < 2){
        for(var i=0;i<node.children.length;i++){
          if(node.children[i].type === 'dir') addNode(node.children[i], childPath(p, node.children[i].name), depth+1, expanded);
        }
      }
    }
    addNode(FS_ROOT, '', 0, true);
  }
  function selectAllFiles(){
    var all = files.querySelectorAll('.efile');
    for(var i=0;i<all.length;i++) all[i].classList.add('sel');
  }
  function renderFiles(){
    files.innerHTML = '';
    var node = getNode(path) || FS_ROOT;
    var list = node.children || [];
    for(var i=0;i<list.length;i++){
      (function(c){
        var n = el('div','efile');
        n.innerHTML = '<div class="ico">' + ICON(fileIcon(c)) + '</div><div>' + esc(c.name) + '</div>';
        n.addEventListener('click', function(){ 
          var all = files.querySelectorAll('.efile');
          for(var j=0;j<all.length;j++) all[j].classList.remove('sel');
          n.classList.add('sel');
          sp1.textContent = c.type === 'file' ? ('大小：' + (c.size || '1 KB')) : '文件夹';
        });
        n.addEventListener('dblclick', function(){
          if(c.type === 'dir') navigate(childPath(path, c.name));
          else openFileNode(c, childPath(path, c.name));
        });
        n.addEventListener('contextmenu', function(e){
          e.preventDefault();
          var all = files.querySelectorAll('.efile');
          for(var j=0;j<all.length;j++) all[j].classList.remove('sel');
          n.classList.add('sel');
          showMenuAt(e.clientX, e.clientY, [
            { label:'打开(O)', action:function(){ if(c.type==='dir') navigate(childPath(path,c.name)); else openFileNode(c, ''); } },
            { sep:true },
            { label:'复制(C)', disabled:true },
            { label:'删除(D)', action:function(){ removeNode(c); } },
            { label:'重命名(M)', disabled:true },
            { sep:true },
            { label:'属性(R)', action:function(){
                msgBox(c.name + ' 属性',
                  '类型：' + (c.type === 'dir' ? '文件夹' : '文件') + '\n' +
                  '位置：' + (path || '我的电脑') + '\n' +
                  '大小：' + (c.size || '—') + '\n' +
                  '创建时间：1998年6月25日', 'info');
              } }
          ]);
        });
        files.appendChild(n);
      })(list[i]);
    }
    if(!list.length){
      var empty = el('div');
      empty.style.cssText = 'color:#808080;padding:10px;';
      empty.textContent = '（该文件夹为空）';
      files.appendChild(empty);
    }
  }
  function removeNode(c){
    var node = getNode(path);
    if(!node) return;
    var i = node.children.indexOf(c);
    if(i >= 0){ node.children.splice(i,1); sndClick(); renderFiles(); buildTree(); }
  }
  function createFolderHere(){
    var node = getNode(path) || FS_ROOT;
    var name = '新建文件夹';
    var k = 1;
    while(findChildLocal(node, name)){ name = '新建文件夹 (' + (++k) + ')'; }
    node.children.push(D(name));
    sndClick(); renderFiles(); buildTree();
  }
  function findChildLocal(node, name){
    for(var i=0;i<node.children.length;i++) if(node.children[i].name === name) return node.children[i];
    return null;
  }
  function navigate(p, force){
    if(!force && p === path) return;
    var node = getNode(p);
    if(!node){ sndError(); msgBox('浏览','找不到“' + p + '”。\n请检查路径是否正确。','error'); return; }
    path = p;
    if(!force){ hist = hist.slice(0, hpos+1); hist.push(p); hpos = hist.length-1; }
    update();
  }
  function goBack(){ if(hpos > 0){ hpos--; path = hist[hpos]; update(); } else sndError(); }
  function goForward(){ if(hpos < hist.length-1){ hpos++; path = hist[hpos]; update(); } else sndError(); }
  function goUp(){ var pp = parentPath(path); if(path === '') return; navigate(pp); }
  function update(){
    addr.textContent = path ? path + '\\' : '我的电脑';
    sp2.textContent = path ? (splitPath(path).slice(-1)[0] || '我的电脑') : '我的电脑';
    var node = getNode(path);
    setWinTitle(rec, path ? (node ? node.name : '浏览') : '我的电脑');
    var cnt = node && node.children ? node.children.length : 0;
    sp1.textContent = cnt + ' 个对象';
    renderFiles(); buildTree();
  }
  rec.goPath = navigate;
  update();
  return rec;
}

/* ==================================================================
   20. 我的电脑
   ================================================================== */
function openMyComputer(){
  var rec = createWindow({ title:'我的电脑', icon:'computer', w:560, h:400 });
  var content = el('div','content');
  content.style.cssText = 'background:#fff;display:flex;flex-wrap:wrap;align-content:flex-start;padding:14px;gap:6px;';
  var items = [
    { name:'3.5 软盘 (A:)', icon:'floppy', path:'3.5 软盘 (A:)' },
    { name:'本地磁盘 (C:)', icon:'drive', path:'本地磁盘 (C:)' },
    { name:'本地磁盘 (D:)', icon:'drive', path:'本地磁盘 (D:)' },
    { name:'控制面板', icon:'cpanel', path:'控制面板', cpl:true },
    { name:'打印机', icon:'printer', path:'', printer:true },
    { name:'拨号网络', icon:'network', path:'', dial:true }
  ];
  for(var i=0;i<items.length;i++){
    (function(it){
      var n = el('div','efile');
      n.style.width = '104px';
      n.innerHTML = '<div class="ico">' + ICON(it.icon) + '</div><div>' + esc(it.name) + '</div>';
      n.addEventListener('click', function(){
        var all = content.querySelectorAll('.efile');
        for(var j=0;j<all.length;j++) all[j].classList.remove('sel');
        n.classList.add('sel');
      });
      n.addEventListener('dblclick', function(){
        if(it.cpl) openControlPanel();
        else if(it.printer) openPrinters();
        else if(it.dial) msgBox('拨号网络','没有可用的调制解调器。\n\n请先安装调制解调器并重新启动计算机。','error');
        else openExplorer(it.path);
      });
      content.appendChild(n);
    })(items[i]);
  }
  var status = el('div','statusbar');
  var s1 = el('div','sp','6 个对象'); s1.style.flex = '1';
  status.appendChild(s1);
  rec.body.appendChild(content);
  rec.body.appendChild(status);
  return rec;
}
function openNetwork(){
  var rec = createWindow({ title:'网上邻居', icon:'network', w:480, h:320 });
  var content = el('div','content');
  content.style.cssText = 'background:#fff;padding:16px;display:flex;flex-wrap:wrap;gap:8px;align-content:flex-start;';
  var names = ['整个网络', 'Microsoft Windows Network'];
  for(var i=0;i<names.length;i++){
    (function(nm){
      var n = el('div','efile');
      n.innerHTML = '<div class="ico">' + ICON(i ? 'network' : 'computer') + '</div><div>' + esc(nm) + '</div>';
      n.addEventListener('dblclick', function(){
        msgBox('网上邻居','无法浏览网络：\n\n网络不可用或未安装网络适配器。','error');
      });
      content.appendChild(n);
    })(names[i]);
  }
  rec.body.appendChild(content);
  return rec;
}
function openRecycle(){
  var rec = createWindow({ title:'回收站', icon:'recycle', w:520, h:340 });
  var content = el('div','content');
  content.style.cssText = 'background:#fff;padding:10px;display:flex;flex-wrap:wrap;gap:6px;align-content:flex-start;';
  var items = ['工作报告.TXT', '未命名.bmp', '新建文件夹'];
  var icons = ['doc','paint','folder'];
  for(var i=0;i<items.length;i++){
    (function(nm, ic){
      var n = el('div','efile');
      n.innerHTML = '<div class="ico">' + ICON(ic) + '</div><div>' + esc(nm) + '</div>';
      n.addEventListener('click', function(){
        var all = content.querySelectorAll('.efile');
        for(var j=0;j<all.length;j++) all[j].classList.remove('sel');
        n.classList.add('sel');
      });
      n.addEventListener('contextmenu', function(e){
        e.preventDefault();
        showMenuAt(e.clientX, e.clientY, [
          { label:'还原(E)', action:function(){ n.remove(); sndDing(); msgBox('回收站','已将“' + nm + '”还原到原位置。','info'); } },
          { label:'删除(D)', action:function(){ n.remove(); sndClick(); } },
          { sep:true },
          { label:'属性(R)', disabled:true }
        ]);
      });
      content.appendChild(n);
    })(items[i], icons[i]);
  }
  var bar = el('div');
  bar.style.cssText = 'padding:4px;display:flex;gap:4px;border-top:1px solid #808080;background:#c0c0c0;';
  bar.appendChild(button('清空回收站(B)', function(){
    content.innerHTML = '';
    sndDing();
    msgBox('回收站','回收站已清空。','info');
  }, 110));
  bar.appendChild(button('还原(E)', function(){
    msgBox('回收站','请先选择要还原的项目。','info');
  }, 80));
  rec.body.appendChild(content);
  rec.body.appendChild(bar);
  return rec;
}
function openBriefcase(){
  var rec = createWindow({ title:'我的公文包', icon:'briefcase', w:460, h:280 });
  var content = el('div','content');
  content.style.cssText = 'background:#fff;padding:16px;font-size:12px;line-height:1.9;';
  content.innerHTML = '<div style="font-weight:bold;margin-bottom:8px">我的公文包</div>' +
    '<div>公文包可以帮您在几台计算机之间同步文件。</div>' +
    '<div style="color:#606060;margin-top:10px">当前公文包为空。将文件拖到此处即可添加。</div>';
  rec.body.appendChild(content);
  return rec;
}
function openPrinters(){
  var rec = createWindow({ title:'打印机', icon:'printer', w:420, h:280 });
  var content = el('div','content');
  content.style.cssText = 'background:#fff;padding:16px;display:flex;flex-wrap:wrap;gap:8px;';
  var n = el('div','efile');
  n.innerHTML = '<div class="ico">' + ICON('printer') + '</div><div>添加打印机</div>';
  n.addEventListener('dblclick', function(){ runAddPrinter(); });
  content.appendChild(n);
  var p = el('div','efile');
  p.innerHTML = '<div class="ico">' + ICON('printer') + '</div><div>HP LaserJet 6L</div>';
  p.addEventListener('dblclick', function(){ msgBox('打印机','打印机当前处于脱机状态。','error'); });
  content.appendChild(p);
  rec.body.appendChild(content);
  return rec;
}
function runAddPrinter(){
  var w = 380, h = 150, p = centerRect(w,h);
  var rec = createWindow({ title:'添加打印机向导', icon:'printer', w:w, h:h, x:p.x, y:p.y, resizable:false, maximizable:false });
  var c = el('div','content');
  c.style.cssText = 'background:#c0c0c0;padding:16px;display:flex;flex-direction:column;gap:10px;';
  c.innerHTML = '<div>本向导帮助您安装打印机。</div><div style="color:#404040">正在搜索即插即用打印机……</div>';
  var box = el('div','prog'); box.style.width = '240px';
  for(var i=0;i<20;i++) box.appendChild(el('i'));
  c.appendChild(box);
  rec.body.appendChild(c);
  var k = 0;
  var t = setInterval(function(){
    k++;
    if(box.firstChild) box.removeChild(box.firstChild);
    box.appendChild(el('i'));
    if(k > 26){
      clearInterval(t);
      msgBox('添加打印机向导','未找到打印机。\n\n请检查打印机电源和电缆连接。','error');
      closeWindow(rec);
    }
  }, 110);
  rec.onClose = function(){ clearInterval(t); };
  return rec;
}

/* ==================================================================
   21. MS-DOS 方式
   ================================================================== */
function openDOS(){
  var rec = createWindow({ title:'MS-DOS 方式', icon:'dos', w:600, h:400 });
  var cwd = 'C:\\';
  var lines = [];
  var screen = el('div','dos');
  var inputLine = el('div');
  var content = el('div','content');
  content.style.cssText = 'background:#000;display:flex;flex-direction:column;';
  content.appendChild(screen);
  rec.body.appendChild(content);

  function print(s){ lines.push(s == null ? '' : String(s)); }
  function render(){
    screen.innerHTML = lines.map(function(l){ return esc(l); }).join('\n') +
      '\n' + esc(cwd) + '>' + esc(buffer) + '<span class="caret"></span>';
    screen.scrollTop = screen.scrollHeight;
  }
  function banner(){
    print('Microsoft(R) Windows 98');
    print('   (C)Copyright Microsoft Corp 1981-1998.');
    print('');
  }
  function dirCmd(arg){
    var node = getNode(splitPath(cwd).join('\\'));
    if(!node){ print('无效的路径'); return; }
    print(' 驱动器 ' + cwd.charAt(0) + ' 中的卷是 本地磁盘');
    print(' 卷的序列号是 1A2B-3C4D');
    print('');
    print(' ' + cwd + ' 的目录');
    print('');
    var files = 0, dirs = 0, bytes = 0;
    var listing = [];
    if(arg !== '/w'){
      listing.push('.' + repeat(' ', 11) + '<DIR>' + repeat(' ', 8) + '.');
      listing.push('..' + repeat(' ', 10) + '<DIR>' + repeat(' ', 8) + '..');
    }
    for(var i=0;i<node.children.length;i++){
      var c = node.children[i];
      if(c.type === 'dir'){
        dirs++;
        listing.push(padRight(c.name.toUpperCase(),12) + '<DIR>' + repeat(' ', 8) + '98-06-25  10:00');
      } else {
        files++;
        listing.push(padRight(c.name.toUpperCase(),12) + padLeft(c.size || '1 KB',9) + '  98-06-25  10:00');
      }
    }
    if(arg === '/w'){
      var buf = '';
      for(var k=0;k<node.children.length;k++){
        buf += padRight(node.children[k].name.toUpperCase(), 15);
        if((k+1) % 4 === 0){ print(buf); buf = ''; }
      }
      if(buf) print(buf);
    } else {
      for(var j=0;j<listing.length;j++) print(listing[j]);
    }
    print('');
    print('       ' + files + ' 个文件   ' + (bytes) + ' 字节');
    print('       ' + dirs + ' 个目录  1,048,576 字节可用');
    print('');
  }
  function repeat(s, n){ var o=''; for(var i=0;i<n;i++) o+=s; return o; }
  function vlen(s){
    s = String(s); var n = 0;
    for(var i=0;i<s.length;i++){
      var c = s.charCodeAt(i);
      n += ((c >= 0x1100 && c <= 0x115F) || (c >= 0x2E80 && c <= 0xA4CF) || (c >= 0xAC00 && c <= 0xD7A3) ||
            (c >= 0xF900 && c <= 0xFAFF) || (c >= 0xFE30 && c <= 0xFE6F) || (c >= 0xFF00 && c <= 0xFF60) ||
            (c >= 0xFFE0 && c <= 0xFFE6)) ? 2 : 1;
    }
    return n;
  }
  function padRight(s, n){ s = String(s); var w = vlen(s); while(w < n){ s += ' '; w++; } return s; }
  function padLeft(s, n){ s = String(s); var w = vlen(s); while(w < n){ s = ' ' + s; w++; } return s; }

  function run(cmdline){
    var raw = cmdline.trim();
    print(cwd + '>' + raw);
    if(!raw) return;
    var parts = raw.split(/\s+/);
    var cmd = parts[0].toLowerCase(), arg = parts.slice(1).join(' ');
    switch(cmd){
      case 'dir': dirCmd(arg.toLowerCase()); break;
      case 'cd':
        if(!arg){ print(cwd); break; }
        if(arg === '..'){ cwd = cwd.replace(/[^\\]+\\?$/,'') || cwd; if(cwd.slice(-1) !== '\\') cwd += '\\'; if(!getNode(splitPath(cwd).join('\\'))) cwd = 'C:\\'; break; }
        if(arg === '\\'){ cwd = cwd.slice(0,3); break; }
        var target = getNode(splitPath(cwd).join('\\') + '\\' + arg) || getNode(arg);
        if(target && target.type === 'dir'){ cwd = (cwd.slice(-1) === '\\' ? cwd : cwd + '\\') + target.name + '\\'; }
        else print('无效的目录');
        break;
      case 'cls': lines = []; break;
      case 'ver': print(''); print('Windows 98 [版本 4.10.1998]'); print(''); break;
      case 'echo': print(arg); break;
      case 'mem': print(''); print('    655,360 字节常规内存'); print('    内存类型        总数       已用       可用'); print('    常规内存       655,360      42,112     613,248'); print(''); break;
      case 'time': print('当前时间：' + new Date().toLocaleTimeString('zh-CN')); break;
      case 'date': print('当前日期：' + new Date().toLocaleDateString('zh-CN')); break;
      case 'type':
        var f = findInNode(arg);
        if(f && f.content){ print(f.content); } else print('找不到文件 - ' + arg);
        break;
      case 'tree': treeCmd(); break;
      case 'vol': print(' 驱动器 ' + cwd.charAt(0) + ' 的卷是 本地磁盘'); print(' 卷的序列号是 1A2B-3C4D'); break;
      case 'chkdsk': print(''); print('正在检查文件系统……'); print('  1,048,576 字节可用磁盘空间。'); print(''); break;
      case 'format': print(''); print('警告：格式化将删除磁盘上的所有数据！'); print('请按 Y 确认，或按 N 取消。（模拟环境中已取消）'); print(''); break;
      case 'win': print('Windows 已经在运行。'); break;
      case 'exit': closeWindow(rec); break;
      case 'help': print('');
        print('DIR      显示目录中的文件和子目录');
        print('CD       显示或更改当前目录');
        print('TYPE     显示文本文件的内容');
        print('TREE     以图形方式显示目录结构');
        print('CLS      清除屏幕');
        print('VER      显示 Windows 版本');
        print('MEM      显示内存使用情况');
        print('TIME     显示当前时间');
        print('DATE     显示当前日期');
        print('EXIT     退出 MS-DOS 方式');
        print(''); break;
      case 'edit': openNotepad('未命名.txt',''); break;
      case 'calc': openCalc(); break;
      default: print('错误的命令或文件名 - ' + parts[0]);
    }
  }
  function findInNode(name){
    var node = getNode(splitPath(cwd).join('\\'));
    if(!node) return null;
    for(var i=0;i<node.children.length;i++){
      if(node.children[i].name.toUpperCase() === String(name).toUpperCase()) return node.children[i];
    }
    return null;
  }
  function treeCmd(){
    var node = getNode(splitPath(cwd).join('\\'));
    print(cwd);
    if(!node) return;
    function walk(n, prefix){
      for(var i=0;i<n.children.length;i++){
        var c = n.children[i];
        var last = (i === n.children.length-1);
        print(prefix + (last ? '└───' : '├───') + c.name);
        if(c.type === 'dir' && c.children.length) walk(c, prefix + (last ? '    ' : '│   '));
      }
    }
    walk(node, '');
    print('');
  }

  var buffer = '';
  function keyHandler(e){
    if(!rec.el.contains(document.activeElement) && document.activeElement !== document.body) {
      /* 仅当窗口处于活动状态时接收输入 */
    }
    if(ACTIVE !== rec) return;
    if(e.key === 'Enter'){
      e.preventDefault();
      run(buffer);
      buffer = '';
      print('');
      render();
      return;
    }
    if(e.key === 'Backspace'){
      e.preventDefault();
      buffer = buffer.slice(0,-1);
      render();
      return;
    }
    if(e.key.length === 1 && !e.ctrlKey && !e.altKey){
      e.preventDefault();
      buffer += e.key;
      render();
    }
  }
  document.addEventListener('keydown', keyHandler);
  rec.onClose = function(){ document.removeEventListener('keydown', keyHandler); };
  focusWin(rec);

  banner();
  print('键入 HELP 可获得命令列表。');
  print('');
  render();
  screen.addEventListener('click', function(){ focusWin(rec); });
  return rec;
}

/* ==================================================================
   22. Internet Explorer
   ================================================================== */
var IE_HOME = 'http://www.microsoft.com/windows98/';
function openIE(url){
  var rec = createWindow({ title:'Microsoft Internet Explorer', icon:'ie', w:660, h:460 });
  var addrInput;
  attachMenuBar(rec, [
    { label:'文件(F)', items:[
      { label:'新建(N)', sub:[{ label:'窗口(W)', action:function(){ openIE(); } }] },
      { label:'打开(O)…', action:function(){ openRun(); } },
      { sep:true },
      { label:'脱机工作(W)', disabled:true },
      { label:'关闭(C)', action:function(){ closeWindow(rec); } }
    ]},
    { label:'编辑(E)', items:[ { label:'全选(A)', disabled:true }, { label:'复制(C)', disabled:true } ]},
    { label:'查看(V)', items:[
      { label:'刷新(R)', action:function(){ go(addrInput.value, true); } },
      { label:'源文件(C)', disabled:true },
      { label:'全屏(F)', action:function(){ maximizeWindow(rec); } }
    ]},
    { label:'收藏(A)', items:[
      { label:'添加到收藏夹(A)…', action:function(){ sndDing(); msgBox('收藏夹','已添加到收藏夹。','info'); } },
      { sep:true },
      { label:'Microsoft', action:function(){ go(IE_HOME); } }
    ]},
    { label:'工具(T)', items:[
      { label:'Internet 选项(O)…', action:function(){ openInternetOptions(); } }
    ]},
    { label:'帮助(H)', items:[
      { label:'关于 Internet Explorer(A)', action:function(){ msgBox('关于 Internet Explorer','Microsoft Internet Explorer 4.0\n版本 4.72.3110.8\n\n版权所有 (C) 1997 Microsoft Corp.','info'); } }
    ]}
  ]);
  var wrap = el('div','ie');
  var bar = el('div','ie-bar');
  var bBack = button('后退', function(){ ieBack(); }, 46);
  var bFwd = button('前进', function(){ ieForward(); }, 46);
  var bStop = button('停止', function(){ sndClick(); }, 46);
  var bRefresh = button('刷新', function(){ go(addrInput.value, true); }, 46);
  var bHome = button('主页', function(){ go(IE_HOME); }, 46);
  addrInput = el('input','ie-addr');
  addrInput.value = url || IE_HOME;
  var bGo = button('转到', function(){ go(addrInput.value); }, 46);
  bar.appendChild(bBack); bar.appendChild(bFwd); bar.appendChild(bStop);
  bar.appendChild(bRefresh); bar.appendChild(bHome);
  bar.appendChild(el('span','lbl','地址(D)：'));
  bar.appendChild(addrInput);
  bar.appendChild(bGo);
  wrap.appendChild(bar);

  var page = el('div','ie-page');
  wrap.appendChild(page);
  var status = el('div','statusbar');
  var s1 = el('div','sp','完成'); s1.style.flex = '1';
  status.appendChild(s1);
  rec.body.appendChild(wrap);
  rec.body.appendChild(status);

  var hist = [], hpos = -1;

  function ieBack(){ if(hpos > 0){ hpos--; show(hist[hpos], true); } else sndError(); }
  function ieForward(){ if(hpos < hist.length-1){ hpos++; show(hist[hpos], true); } else sndError(); }

  function go(u, noHist){
    if(!u) return;
    if(u.indexOf('http') !== 0) u = 'http://' + u;
    if(!noHist){ hist = hist.slice(0, hpos+1); hist.push(u); hpos = hist.length-1; }
    addrInput.value = u;
    show(u);
  }
  function show(u, fromHist){
    if(!fromHist){ /* 已处理 */ }
    addrInput.value = u;
    status.querySelector('.sp').textContent = '正在打开网页…';
    var host = u.replace(/^https?:\/\//,'').split('/')[0];
    var content = PAGE_DB[host];
    setTimeout(function(){
      if(content){
        page.innerHTML = content.html;
        setWinTitle(rec, content.title + ' - Microsoft Internet Explorer');
        status.querySelector('.sp').textContent = '完成';
      } else {
        page.innerHTML = '<h1>该页无法显示</h1>' +
          '<p>要查找的页 <b>' + esc(u) + '</b> 目前不可用。此网站可能遇到技术问题，或您需要检查浏览器设置。</p>' +
          '<hr><p style="color:#666">HTTP 404 - 未找到文件<br>Internet Explorer</p>';
        setWinTitle(rec, '该页无法显示 - Microsoft Internet Explorer');
        status.querySelector('.sp').textContent = '完成，但网页上有错误';
        sndError();
      }
    }, 220);
  }
  addrInput.addEventListener('keydown', function(e){
    if(e.key === 'Enter'){ e.preventDefault(); go(addrInput.value); }
  });
  page.addEventListener('click', function(e){
    var a = e.target.closest('a[data-href]');
    if(a){ e.preventDefault(); go(a.getAttribute('data-href')); }
  });
  go(url || IE_HOME);
  return rec;
}
var PAGE_DB = {
  'www.microsoft.com': {
    title:'Microsoft Windows 98',
    html:'<div style="text-align:center;border-bottom:2px solid #000080;padding-bottom:10px">' +
      '<span style="font-size:22px;font-weight:bold;color:#000080">Microsoft</span>' +
      '<span style="font-size:16px;margin-left:10px">Windows 98</span></div>' +
      '<h1>欢迎光临 Windows 98 主页</h1>' +
      '<div class="ie-marquee"><span>Windows 98 是第一个为 Internet 设计的操作系统 —— 更快、更稳定、更好用！</span></div>' +
      '<p>Windows 98 让您的计算机与 Internet 紧密相连：</p>' +
      '<ul><li>Internet Explorer 4.0 集成在桌面中</li><li>支持 USB 设备和 DVD</li><li>多显示器支持</li><li>更快的启动速度和关机速度</li></ul>' +
      '<hr><p><a data-href="http://www.microsoft.com/support">技术支持</a> · ' +
      '<a data-href="http://www.example.com/">示例站点（404）</a></p>'
  },
  'www.example.com': null
};
function openInternetOptions(){
  var w = 400, h = 260, p = centerRect(w,h);
  var rec = createWindow({ title:'Internet 选项', icon:'ie', w:w, h:h, x:p.x, y:p.y, resizable:false, maximizable:false });
  var c = el('div','content');
  c.style.cssText = 'background:#c0c0c0;padding:16px;display:flex;flex-direction:column;gap:12px;';
  c.innerHTML = '<div><b>主页</b></div>' +
    '<div style="display:flex;gap:6px;align-items:center"><span>地址(R)：</span>' +
    '<input class="fld" style="flex:1" value="http://www.microsoft.com/windows98/"></div>' +
    '<div style="border-top:1px solid #808080;padding-top:10px"><b>Internet 临时文件</b></div>' +
    '<div style="color:#404040">已使用的磁盘空间：0 MB</div>';
  var row = el('div');
  row.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;margin-top:auto;';
  row.appendChild(button('确定', function(){ closeWindow(rec); }));
  row.appendChild(button('取消', function(){ closeWindow(rec); }));
  c.appendChild(row);
  rec.body.appendChild(c);
  return rec;
}

/* ==================================================================
   23. Outlook Express
   ================================================================== */
function openOutlook(){
  var rec = createWindow({ title:'收件箱 - Outlook Express', icon:'doc', w:640, h:420 });
  attachMenuBar(rec, [
    { label:'文件(F)', items:[
      { label:'新建(N)', sub:[{ label:'邮件(M)', action:composeMail }] },
      { sep:true },
      { label:'退出(X)', action:function(){ closeWindow(rec); } }
    ]},
    { label:'编辑(E)', items:[{ label:'全选(A)', disabled:true }]},
    { label:'查看(V)', items:[{ label:'刷新(R)', disabled:true }]},
    { label:'工具(T)', items:[{ label:'发送和接收(S)', action:function(){ sndDing(); msgBox('Outlook Express','没有新邮件。','info'); } }]},
    { label:'帮助(H)', items:[{ label:'关于(A)', action:function(){ msgBox('关于 Outlook Express','Outlook Express 4.0\n版本 4.72.3110.5','info'); } }]}
  ]);
  var wrap = el('div','exp');
  var bar = el('div','exp-bar');
  bar.appendChild(button('新邮件', composeMail, 64));
  bar.appendChild(button('回复', function(){ msgBox('Outlook Express','请先选择一封邮件。','info'); }, 56));
  bar.appendChild(button('删除', function(){ msgBox('Outlook Express','请先选择一封邮件。','info'); }, 56));
  wrap.appendChild(bar);
  var main = el('div','exp-main');
  var list = el('div');
  list.style.cssText = 'width:210px;flex:0 0 210px;background:#fff;border-right:1px solid #808080;overflow:auto;';
  var mails = [
    { from:'Microsoft Windows 更新', subj:'欢迎使用 Windows 98', body:'感谢您安装 Windows 98。\n\n本邮件介绍一些新特性：\n· 活动桌面\n· 快速启动工具栏\n· 支持多个显示器\n\n祝您使用愉快！' },
    { from:'系统管理员', subj:'关于磁盘空间的提醒', body:'您的 C 盘剩余空间不足 10%。\n\n建议删除不需要的文件，或清空回收站。' },
    { from:'系统管理员', subj:'系统维护通知', body:'系统将在本周日 02:00 进行维护。\n\n请提前保存正在编辑的文件。' }
  ];
  var view = el('div','ie-page');
  view.style.flex = '1';
  main.appendChild(list); main.appendChild(view);
  wrap.appendChild(main);
  rec.body.appendChild(wrap);

  function showMail(m){
    view.innerHTML = '<div style="border-bottom:1px solid #999;padding-bottom:8px;margin-bottom:10px">' +
      '<div><b>发件人：</b>' + esc(m.from) + '</div>' +
      '<div><b>主题：</b>' + esc(m.subj) + '</div>' +
      '<div><b>日期：</b>1998年6月25日 10:24</div></div>' +
      '<div style="white-space:pre-wrap">' + esc(m.body) + '</div>';
  }
  for(var i=0;i<mails.length;i++){
    (function(m){
      var row = el('div');
      row.style.cssText = 'padding:5px 7px;border-bottom:1px solid #e0e0e0;cursor:default;font-size:12px;';
      row.innerHTML = '<div style="font-weight:bold">' + esc(m.subj) + '</div><div style="color:#666">' + esc(m.from) + '</div>';
      row.addEventListener('click', function(){
        var all = list.children;
        for(var j=0;j<all.length;j++) all[j].style.background = '';
        row.style.background = '#000080'; row.style.color = '#fff';
        showMail(m);
      });
      list.appendChild(row);
    })(mails[i]);
  }
  showMail(mails[0]);
  return rec;
}
function composeMail(){
  var w = 520, h = 360, p = centerRect(w,h);
  var rec = createWindow({ title:'新邮件', icon:'doc', w:w, h:h, x:p.x, y:p.y });
  var c = el('div','content');
  c.style.cssText = 'background:#c0c0c0;display:flex;flex-direction:column;padding:6px;gap:4px;';
  c.innerHTML = '<div style="display:flex;gap:6px;align-items:center"><span style="width:52px">收件人：</span><input class="fld" style="flex:1"></div>' +
    '<div style="display:flex;gap:6px;align-items:center"><span style="width:52px">主题：</span><input class="fld" style="flex:1"></div>';
  var body = el('textarea','np-text');
  body.style.cssText = 'flex:1;background:#fff;border:2px solid;border-color:#808080 #fff #fff #808080;padding:6px;';
  c.appendChild(body);
  var row = el('div');
  row.style.cssText = 'display:flex;gap:6px;padding-top:4px;';
  row.appendChild(button('发送', function(){
    sndDing(); closeWindow(rec); msgBox('Outlook Express','邮件已发送到“发件箱”。\n\n（模拟环境：邮件不会真正发送）','info');
  }));
  row.appendChild(button('取消', function(){ closeWindow(rec); }));
  c.appendChild(row);
  rec.body.appendChild(c);
  return rec;
}

/* ==================================================================
   24. 控制面板
   ================================================================== */
function openControlPanel(){
  var rec = createWindow({ title:'控制面板', icon:'cpanel', w:540, h:380 });
  var content = el('div','content');
  content.style.cssText = 'background:#fff;padding:14px;display:flex;flex-wrap:wrap;gap:4px;align-content:flex-start;';
  var items = [
    { n:'显示', i:'computer', f:openProperties },
    { n:'日期/时间', i:'settings', f:openDateTime },
    { n:'鼠标', i:'computer', f:function(){ openSimpleCpl('鼠标','双击速度：中\n指针方案：Windows 标准'); } },
    { n:'键盘', i:'settings', f:function(){ openSimpleCpl('键盘','重复延迟：中\n重复率：中\n光标闪烁频率：中'); } },
    { n:'声音', i:'settings', f:openSoundCpl },
    { n:'系统', i:'computer', f:openSystemCpl },
    { n:'添加/删除程序', i:'folder', f:openAddRemove },
    { n:'网络', i:'network', f:function(){ msgBox('网络','已安装下列网络组件：\n\n· 拨号适配器\n· TCP/IP\n· Microsoft 网络客户端','info'); } },
    { n:'用户', i:'logoff', f:function(){ msgBox('用户','当前用户：Administrator\n\n本机为单用户模式。','info'); } },
    { n:'打印机', i:'printer', f:openPrinters },
    { n:'电源管理', i:'settings', f:function(){ msgBox('电源管理','当前电源方案：家庭/办公室桌面\n\n关闭监视器：从不用\n关闭硬盘：从不用','info'); } },
    { n:'调制解调器', i:'network', f:function(){ msgBox('调制解调器','未检测到调制解调器。','error'); } }
  ];
  for(var i=0;i<items.length;i++){
    (function(it){
      var n = el('div','efile');
      n.style.width = '92px';
      n.innerHTML = '<div class="ico">' + ICON(it.i) + '</div><div>' + esc(it.n) + '</div>';
      n.addEventListener('click', function(){
        var all = content.querySelectorAll('.efile');
        for(var j=0;j<all.length;j++) all[j].classList.remove('sel');
        n.classList.add('sel');
      });
      n.addEventListener('dblclick', function(){ it.f(); });
      content.appendChild(n);
    })(items[i]);
  }
  rec.body.appendChild(content);
  return rec;
}
function openSimpleCpl(title, text){
  var w = 360, h = 180, p = centerRect(w,h);
  var rec = createWindow({ title:title + ' 属性', icon:'settings', w:w, h:h, x:p.x, y:p.y, resizable:false, maximizable:false });
  var c = el('div','content');
  c.style.cssText = 'background:#c0c0c0;padding:16px;display:flex;flex-direction:column;gap:10px;';
  var pre = el('div'); pre.style.whiteSpace = 'pre-wrap'; pre.textContent = text;
  c.appendChild(pre);
  var row = el('div');
  row.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;margin-top:auto;';
  row.appendChild(button('确定', function(){ closeWindow(rec); }));
  row.appendChild(button('取消', function(){ closeWindow(rec); }));
  c.appendChild(row);
  rec.body.appendChild(c);
  return rec;
}
function openDateTime(){
  var w = 340, h = 250, p = centerRect(w,h);
  var rec = createWindow({ title:'日期/时间 属性', icon:'settings', w:w, h:h, x:p.x, y:p.y, resizable:false, maximizable:false });
  var c = el('div','content');
  c.style.cssText = 'background:#c0c0c0;padding:16px;display:flex;flex-direction:column;gap:10px;';
  var d = new Date();
  c.innerHTML = '<div style="font-size:12px">日期(D)：</div>' +
    '<div class="fld" style="text-align:center;font-size:15px;padding:6px">' +
    d.getFullYear() + '年' + (d.getMonth()+1) + '月' + d.getDate() + '日</div>' +
    '<div style="font-size:12px;margin-top:6px">时间(T)：</div>' +
    '<div class="fld" id="dtTime" style="text-align:center;font-size:15px;padding:6px">' +
    pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()) + '</div>' +
    '<div style="color:#606060;margin-top:4px">时区：北京、重庆、香港、乌鲁木齐</div>';
  var row = el('div');
  row.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;margin-top:auto;';
  row.appendChild(button('确定', function(){ closeWindow(rec); }));
  row.appendChild(button('取消', function(){ closeWindow(rec); }));
  c.appendChild(row);
  rec.body.appendChild(c);
  var t = setInterval(function(){
    var dd = new Date();
    var node = c.querySelector('#dtTime');
    if(node) node.textContent = pad2(dd.getHours()) + ':' + pad2(dd.getMinutes()) + ':' + pad2(dd.getSeconds());
  }, 1000);
  rec.onClose = function(){ clearInterval(t); };
  return rec;
}
function openSoundCpl(){
  var w = 360, h = 220, p = centerRect(w,h);
  var rec = createWindow({ title:'声音 属性', icon:'settings', w:w, h:h, x:p.x, y:p.y, resizable:false, maximizable:false });
  var c = el('div','content');
  c.style.cssText = 'background:#c0c0c0;padding:16px;display:flex;flex-direction:column;gap:10px;';
  c.innerHTML = '<div>事件(E)：</div><select class="fld" style="padding:2px"><option>启动 Windows</option><option>关闭 Windows</option><option>默认响声</option><option>菜单命令</option></select>';
  var row = el('div');
  row.style.cssText = 'display:flex;gap:6px;';
  row.appendChild(button('试听', function(){ sndDing(); }, 70));
  row.appendChild(button('停止', function(){ sndClick(); }, 70));
  c.appendChild(row);
  var row2 = el('div');
  row2.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;margin-top:auto;';
  row2.appendChild(button('确定', function(){ closeWindow(rec); }));
  row2.appendChild(button('取消', function(){ closeWindow(rec); }));
  c.appendChild(row2);
  rec.body.appendChild(c);
  return rec;
}
function openSystemCpl(){
  var w = 380, h = 300, p = centerRect(w,h);
  var rec = createWindow({ title:'系统 属性', icon:'computer', w:w, h:h, x:p.x, y:p.y, resizable:false, maximizable:false });
  var c = el('div','content');
  c.style.cssText = 'background:#c0c0c0;padding:14px;font-size:12px;line-height:1.8;';
  c.innerHTML = '<div style="display:flex;gap:12px;align-items:center;margin-bottom:10px">' +
    '<div style="width:44px;height:44px">' + ICON('computer') + '</div>' +
    '<div><b>系统：</b><br>Microsoft Windows 98<br>4.10.1998</div></div>' +
    '<div class="fld" style="background:#fff;padding:10px;line-height:1.9">' +
    '<b>计算机：</b><br>Intel Pentium II 350MHz<br>64.0MB 内存<br><br>' +
    '<b>注册给：</b><br>本机用户<br>00000000-00000000-00000000<br><br>' +
    '<b>计算机名：</b>W98-PC</div>';
  rec.body.appendChild(c);
  return rec;
}
function openAddRemove(){
  var w = 430, h = 300, p = centerRect(w,h);
  var rec = createWindow({ title:'添加/删除程序 属性', icon:'folder', w:w, h:h, x:p.x, y:p.y, resizable:false, maximizable:false });
  var c = el('div','content');
  c.style.cssText = 'background:#c0c0c0;padding:10px;font-size:12px;';
  c.innerHTML = '<div style="margin-bottom:6px">已安装下列程序：</div>';
  var list = el('div');
  list.className = 'fld';
  list.style.cssText = 'background:#fff;height:190px;overflow:auto;padding:2px;';
  var progs = ['Microsoft Windows 98 系统文件','Microsoft Internet Explorer 4.0','Outlook Express 4.0','Windows Media Player','磁盘碎片整理程序','游戏'];
  for(var i=0;i<progs.length;i++){
    var row = el('div');
    row.style.cssText = 'padding:4px 6px;cursor:default;';
    row.textContent = progs[i];
    row.addEventListener('click', function(){
      var all = list.children;
      for(var j=0;j<all.length;j++) all[j].style.background='';
      row.style.background = '#000080'; row.style.color = '#fff';
    });
    list.appendChild(row);
  }
  c.appendChild(list);
  var row2 = el('div');
  row2.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;padding-top:8px;';
  row2.appendChild(button('确定', function(){ closeWindow(rec); }));
  row2.appendChild(button('取消', function(){ closeWindow(rec); }));
  c.appendChild(row2);
  rec.body.appendChild(c);
  return rec;
}

/* ==================================================================
   25. 显示属性
   ================================================================== */
var WALLPAPERS = [
  { name:'（无）', css:'#008080' },
  { name:'蓝天', css:'linear-gradient(180deg,#06356e 0%,#1a6fbe 40%,#7fbde8 75%,#cfe9fa 100%)' },
  { name:'云彩', css:'radial-gradient(60% 50% at 30% 30%,#ffffff 0%,rgba(255,255,255,0) 60%),linear-gradient(180deg,#0d6fbf,#79c1ea)' },
  { name:'晚霞', css:'linear-gradient(180deg,#2a1b4d 0%,#a83a6b 45%,#ef8f4c 80%,#ffd38a 100%)' },
  { name:'森林', css:'linear-gradient(180deg,#0b3d1e 0%,#14622f 60%,#2b8b46 100%)' },
  { name:'花岗岩', css:'repeating-conic-gradient(#8a8a8a 0 25%,#a0a0a0 0 50%) 0 0/4px 4px' },
  { name:'蓝绿渐变', css:'linear-gradient(135deg,#004d4d,#008080,#00b3b3)' }
];
function openProperties(){
  var w = 420, h = 330, p = centerRect(w,h);
  var rec = createWindow({ title:'显示 属性', icon:'computer', w:w, h:h, x:p.x, y:p.y, resizable:false, maximizable:false });
  var body = el('div','wbody');
  var tabs = el('div','tabs');
  var names = ['背景','屏幕保护程序','外观','效果','设置'];
  var pages = [];
  var current = 0;
  for(var i=0;i<names.length;i++){
    (function(idx){
      var t = el('div','tab' + (idx === 0 ? ' on' : ''), names[idx]);
      t.addEventListener('click', function(){
        var all = tabs.children;
        for(var j=0;j<all.length;j++) all[j].classList.remove('on');
        t.classList.add('on');
        for(var k=0;k<pages.length;k++) pages[k].style.display = (k === idx ? 'block' : 'none');
        current = idx;
      });
      tabs.appendChild(t);
    })(i);
  }
  body.appendChild(tabs);

  /* 背景页 */
  var p1 = el('div','tabpane');
  var preview = el('div');
  preview.style.cssText = 'height:86px;border:2px solid;border-color:#808080 #fff #fff #808080;margin-bottom:8px;position:relative;overflow:hidden;';
  var mini = el('div');
  mini.style.cssText = 'position:absolute;right:6px;bottom:4px;width:80px;';
  mini.innerHTML = '<div style="height:12px;background:#c0c0c0;border:1px solid #000;display:flex;align-items:center;padding:0 2px"><div style="width:22px;height:4px;background:#000080"></div></div>' +
    '<div style="height:22px;background:#c0c0c0;border:1px solid #000;border-top:0;margin:0 8px"></div>';
  preview.appendChild(mini);
  p1.appendChild(preview);
  var listWrap = el('div');
  listWrap.style.cssText = 'display:flex;gap:8px;';
  var wpList = el('div');
  wpList.className = 'fld';
  wpList.style.cssText = 'flex:1;background:#fff;height:76px;overflow:auto;padding:1px;';
  var selIdx = 1;
  WALLPAPERS.forEach(function(wp, idx){
    var row = el('div');
    row.style.cssText = 'padding:2px 5px;cursor:default;font-size:12px;white-space:nowrap;';
    row.textContent = wp.name;
    if(idx === selIdx){ row.style.background = '#000080'; row.style.color = '#fff'; }
    row.addEventListener('click', function(){
      var all = wpList.children;
      for(var j=0;j<all.length;j++){ all[j].style.background=''; all[j].style.color=''; }
      row.style.background = '#000080'; row.style.color = '#fff';
      selIdx = idx;
      preview.style.background = wp.css;
      sndClick();
    });
    row.addEventListener('dblclick', function(){ selIdx = idx; apply(); });
    wpList.appendChild(row);
  });
  var btns = el('div');
  btns.style.cssText = 'display:flex;flex-direction:column;gap:4px;';
  btns.appendChild(button('确定', function(){ closeWindow(rec); }, 70));
  btns.appendChild(button('取消', function(){ closeWindow(rec); }, 70));
  btns.appendChild(button('应用', function(){ apply(); sndClick(); }, 70));
  listWrap.appendChild(wpList); listWrap.appendChild(btns);
  p1.appendChild(listWrap);
  function apply(){
    desktop.style.background = WALLPAPERS[selIdx] ? WALLPAPERS[selIdx].css : '#008080';
    preview.style.background = desktop.style.background;
    sndDing();
  }
  preview.style.background = WALLPAPERS[selIdx].css;
  body.appendChild(p1); pages.push(p1);

  /* 屏幕保护 */
  var p2 = el('div','tabpane');
  p2.style.display = 'none';
  p2.innerHTML = '<div style="margin-bottom:8px">屏幕保护程序(S)：</div>';
  var ssSel = el('select');
  ssSel.className = 'fld';
  ssSel.style.width = '100%';
  ['（无）','飞行窗口','三维文字','滚动字幕'].forEach(function(n){
    var o = document.createElement('option'); o.textContent = n; ssSel.appendChild(o);
  });
  p2.appendChild(ssSel);
  var waitRow = el('div');
  waitRow.style.cssText = 'margin-top:10px;display:flex;align-items:center;gap:6px;';
  waitRow.innerHTML = '<span>等待(W)：</span><input class="fld" style="width:50px;text-align:right" value="1"> 分钟';
  p2.appendChild(waitRow);
  var pv = el('div');
  pv.style.cssText = 'margin-top:12px;display:flex;gap:6px;';
  pv.appendChild(button('预览(V)', function(){ previewScreensaver(ssSel.value); }, 70));
  pv.appendChild(button('设置(T)', function(){ msgBox('屏幕保护程序','飞行窗口设置：\n\n· 弯曲的线条数：10\n· 速度：中','info'); }, 70));
  p2.appendChild(pv);
  body.appendChild(p2); pages.push(p2);

  /* 外观 */
  var p3 = el('div','tabpane');
  p3.style.display = 'none';
  p3.innerHTML = '<div style="margin-bottom:8px">方案(S)：</div>' +
    '<select class="fld" style="width:100%;margin-bottom:10px"><option>Windows 标准</option><option>Windows 标准（大）</option><option>高对比度黑色</option></select>' +
    '<div style="margin-bottom:8px">项目(I)：</div>' +
    '<select class="fld" style="width:100%"><option>桌面</option><option>活动窗口标题栏</option><option>菜单</option><option>消息框</option></select>' +
    '<div style="margin-top:12px;color:#404040;font-size:12px">字体：宋体 8 磅</div>';
  body.appendChild(p3); pages.push(p3);

  /* 效果 */
  var p4 = el('div','tabpane');
  p4.style.display = 'none';
  p4.innerHTML = '<div style="margin-bottom:8px">桌面图标：</div>' +
    '<div style="line-height:2"><label><input type="checkbox" checked> 使用大图标(L)</label><br>' +
    '<label><input type="checkbox"> 以动画方式显示窗口内容(W)</label><br>' +
    '<label><input type="checkbox"> 平滑屏幕字体边缘(S)</label><br>' +
    '<label><input type="checkbox" checked> 显示窗口内容时拖动(D)</label></div>' +
    '<div style="margin-top:12px;color:#404040">更改图标(C)…</div>';
  body.appendChild(p4); pages.push(p4);

  /* 设置 */
  var p5 = el('div','tabpane');
  p5.style.display = 'none';
  p5.innerHTML = '<div style="display:flex;gap:12px;align-items:center">' +
    '<div style="width:52px;height:44px">' + ICON('computer') + '</div>' +
    '<div>显示：<br>SVGA 1024 x 768 像素<br>真彩色 (32 位)</div></div>' +
    '<div class="fld" style="margin-top:12px;padding:8px;background:#fff;height:110px">' +
    '<div style="color:#606060">拖动滑块可更改屏幕分辨率。</div>' +
    '<div style="margin-top:8px">颜色(C)：<select class="fld" style="padding:1px"><option>真彩色 (32 位)</option><option>增强色 (16 位)</option><option>256 色</option></select></div>' +
    '<div style="margin-top:8px">屏幕区域(S)：<select class="fld" style="padding:1px"><option>1024 x 768</option><option>800 x 600</option><option>640 x 480</option></select></div>' +
    '</div>';
  body.appendChild(p5); pages.push(p5);

  rec.body.appendChild(body);
  return rec;
}
function previewScreensaver(kind){
  if(kind === '（无）'){ sndError(); msgBox('屏幕保护程序','请先选择一个屏幕保护程序。','info'); return; }
  var ov = el('div');
  ov.style.cssText = 'position:fixed;inset:0;background:#000;z-index:97000;overflow:hidden;cursor:none;';
  document.body.appendChild(ov);
  var items = [];
  for(var i=0;i<14;i++){
    var s = el('div');
    s.textContent = kind === '三维文字' ? 'Windows 98' : (kind === '滚动字幕' ? '欢迎使用 Windows 98' : '●');
    s.style.cssText = 'position:absolute;color:#fff;font-family:"宋体";font-size:' + (kind === '滚动字幕' ? 26 : 30) + 'px;white-space:nowrap;';
    s.style.left = Math.random()*400 + 'px';
    s.style.top = Math.random()*300 + 'px';
    ov.appendChild(s);
    items.push({ el:s, x:Math.random()*400, y:Math.random()*300, vx:(Math.random()-.5)*5, vy:(Math.random()-.5)*5 });
  }
  var raf = null;
  function loop(){
    for(var i=0;i<items.length;i++){
      var it = items[i];
      it.x += it.vx; it.y += it.vy;
      if(it.x < 0 || it.x > ov.clientWidth - 80) it.vx *= -1;
      if(it.y < 0 || it.y > ov.clientHeight - 40) it.vy *= -1;
      it.x = clamp(it.x, 0, ov.clientWidth - 80);
      it.y = clamp(it.y, 0, ov.clientHeight - 40);
      it.el.style.transform = 'translate(' + it.x + 'px,' + it.y + 'px)';
    }
    raf = requestAnimationFrame(loop);
  }
  loop();
  setTimeout(function(){
    cancelAnimationFrame(raf);
    if(ov.parentNode) ov.parentNode.removeChild(ov);
  }, 3000);
}

/* ==================================================================
   26. 任务栏属性
   ================================================================== */
function openTaskbarProps(){
  var w = 380, h = 260, p = centerRect(w,h);
  var rec = createWindow({ title:'任务栏 属性', icon:'settings', w:w, h:h, x:p.x, y:p.y, resizable:false, maximizable:false });
  var c = el('div','content');
  c.style.cssText = 'background:#c0c0c0;padding:16px;font-size:12px;';
  c.innerHTML = '<div style="line-height:2.1">' +
    '<label><input type="checkbox" id="tbTop" checked> 总在最前(T)</label><br>' +
    '<label><input type="checkbox" id="tbAuto"> 自动隐藏(A)</label><br>' +
    '<label><input type="checkbox" id="tbClock" checked> 显示时钟(K)</label><br>' +
    '<label><input type="checkbox" id="tbSmall"> 在“开始”菜单中显示小图标(S)</label></div>' +
    '<div style="margin-top:14px;color:#404040">开始菜单程序：单击“开始”菜单中的项目即可启动程序。</div>';
  var row = el('div');
  row.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;margin-top:12px;';
  row.appendChild(button('确定', function(){
    var showClock = c.querySelector('#tbClock').checked;
    clockEl.style.display = showClock ? '' : 'none';
    var top = c.querySelector('#tbTop').checked;
    taskbar.style.zIndex = top ? 93000 : 5;
    var auto = c.querySelector('#tbAuto').checked;
    taskbar.style.transition = 'transform .25s';
    if(auto){
      taskbar.onmouseenter = function(){ taskbar.style.transform = 'translateY(0)'; };
      document.addEventListener('mousemove', function(e){
        if(!auto) return;
        if(e.clientY > window.innerHeight - 6) taskbar.style.transform = 'translateY(0)';
        else if(e.clientY < window.innerHeight - 40) taskbar.style.transform = 'translateY(22px)';
      });
    } else {
      taskbar.style.transform = 'translateY(0)';
      taskbar.onmouseenter = null;
    }
    closeWindow(rec); sndClick();
  }));
  row.appendChild(button('取消', function(){ closeWindow(rec); }));
  c.appendChild(row);
  rec.body.appendChild(c);
  return rec;
}

/* ==================================================================
   27. 查找 / 运行 / 帮助 / 关于 / 欢迎 / 关机对话框
   ================================================================== */
function openFind(){
  var w = 480, h = 360, p = centerRect(w,h);
  var rec = createWindow({ title:'查找：所有文件', icon:'find', w:w, h:h, x:p.x, y:p.y });
  var c = el('div','content');
  c.style.cssText = 'background:#c0c0c0;padding:10px;font-size:12px;display:flex;flex-direction:column;gap:6px;';
  c.innerHTML = '<div style="display:flex;gap:6px;align-items:center"><span style="width:80px">名称(N)：</span><input id="findQ" class="fld" style="flex:1" value="*.*"></div>' +
    '<div style="display:flex;gap:6px;align-items:center"><span style="width:80px">包含文字(C)：</span><input class="fld" style="flex:1"></div>' +
    '<div style="display:flex;gap:6px;align-items:center"><span style="width:80px">搜索(S)：</span><input class="fld" style="flex:1" value="C:\\"></div>';
  var row = el('div');
  row.style.cssText = 'display:flex;gap:6px;';
  row.appendChild(button('开始查找(F)', function(){ doFind(); }, 90));
  row.appendChild(button('停止(P)', function(){ sndClick(); }, 70));
  row.appendChild(button('新搜索(W)', function(){ result.innerHTML=''; }, 80));
  c.appendChild(row);
  var result = el('div');
  result.className = 'fld';
  result.style.cssText = 'flex:1;background:#fff;overflow:auto;padding:2px;';
  c.appendChild(result);

  function doFind(){
    var q = (c.querySelector('#findQ').value || '*').replace(/\*/g,'').toLowerCase();
    result.innerHTML = '';
    var hits = [];
    (function walk(node, path){
      for(var i=0;i<node.children.length;i++){
        var ch = node.children[i];
        var cp = path ? path + '\\' + ch.name : ch.name;
        if(!q || ch.name.toLowerCase().indexOf(q) >= 0) hits.push({ n:ch, p:cp });
        if(ch.type === 'dir') walk(ch, cp);
      }
    })(FS_ROOT, '');
    if(!hits.length){
      result.innerHTML = '<div style="padding:8px;color:#800000">没有找到匹配的文件。</div>';
      sndError();
      return;
    }
    for(var i=0;i<hits.length;i++){
      (function(h){
        var r = el('div');
        r.style.cssText = 'padding:4px 6px;display:flex;gap:6px;align-items:center;cursor:default;';
        r.innerHTML = '<span style="width:16px;height:16px;display:inline-block">' + ICON(fileIcon(h.n)) + '</span>' +
          '<span>' + esc(h.n.name) + '</span><span style="color:#808080;margin-left:auto">' + esc(h.p) + '</span>';
        r.addEventListener('dblclick', function(){
          if(h.n.type === 'file') openFileNode(h.n, h.p);
          else openExplorer(h.p);
        });
        r.addEventListener('mouseenter', function(){ r.style.background = '#000080'; r.style.color='#fff'; });
        r.addEventListener('mouseleave', function(){ r.style.background = ''; r.style.color=''; });
        result.appendChild(r);
      })(hits[i]);
    }
    result.insertAdjacentHTML('afterbegin', '<div style="padding:4px 6px;color:#000080">找到 ' + hits.length + ' 个对象：</div>');
    sndDing();
  }
  rec.body.appendChild(c);
  return rec;
}
function openRun(){
  var w = 380, h = 168, p = centerRect(w,h);
  var rec = createWindow({ title:'运行', icon:'run', w:w, h:h, x:p.x, y:p.y, resizable:false, maximizable:false });
  var c = el('div','content');
  c.style.cssText = 'background:#c0c0c0;padding:16px;font-size:12px;display:flex;flex-direction:column;gap:8px;';
  c.innerHTML = '<div style="display:flex;gap:10px;align-items:flex-start">' +
    '<div style="width:32px;height:32px;flex:0 0 32px">' + ICON('run') + '</div>' +
    '<div style="line-height:1.5">请键入程序、文件夹、文档或 Internet 资源的名称，Windows 将为您打开它。</div></div>' +
    '<div style="display:flex;gap:6px;align-items:center"><span>打开(O)：</span><input id="runInput" class="fld" style="flex:1"></div>';
  var row = el('div');
  row.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;margin-top:4px;';
  row.appendChild(button('确定', function(){ exec(c.querySelector('#runInput').value); }));
  row.appendChild(button('取消', function(){ closeWindow(rec); }));
  row.appendChild(button('浏览(B)…', function(){ msgBox('浏览','此模拟环境不支持文件浏览对话框。','info'); }, 78));
  c.appendChild(row);
  rec.body.appendChild(c);
  setTimeout(function(){ var i = c.querySelector('#runInput'); if(i) i.focus(); }, 50);

  function exec(cmd){
    var s = (cmd || '').trim().toLowerCase().replace(/\.exe$/,'');
    if(!s){ sndError(); return; }
    closeWindow(rec);
    var map = {
      'notepad':'openNotepad', '记事本':'openNotepad',
      'calc':'openCalc', '计算器':'openCalc',
      'mspaint':'openPaint', 'pbrush':'openPaint', '画图':'openPaint',
      'winmine':'openMinesweeper', '扫雷':'openMinesweeper',
      'sol':'openSolitaire', '纸牌':'openSolitaire',
      'command':'openDOS', 'cmd':'openDOS', 'command.com':'openDOS',
      'explorer':'openExplorer', '资源管理器':'openExplorer',
      'control':'openControlPanel', '控制面板':'openControlPanel',
      'iexplore':'openIE', 'internet explorer':'openIE',
      'msimn':'openOutlook', 'outlook':'openOutlook',
      'winver':'openAbout', 'welcome':'openWelcome',
      'help':'openHelp', 'winhelp':'openHelp',
      'wordpad':'openWordpad', 'write':'openWordpad',
      'taskbar':'openTaskbarProps', 'rundll32':'openTaskbarProps'
    };
    if(map[s] && typeof window[map[s]] === 'function'){ window[map[s]](); return; }
    if(s === 'win' || s === 'windows'){ msgBox('Windows','Windows 已在运行。','info'); return; }
    if(s === 'regedit'){ msgBox('注册表编辑器','此模拟环境不包含注册表编辑器。','error'); return; }
    if(s === 'd:' || s === 'c:'){ openExplorer(s === 'd:' ? '本地磁盘 (D:)' : '本地磁盘 (C:)'); return; }
    sndError();
    msgBox('运行', '找不到文件“' + cmd + '”（或它的组件之一）。\n\n请确定路径和文件名是否正确，且所需的库文件均可用。', 'error');
  }
  return rec;
}
function openAbout(){
  msgBox('关于 Windows',
    'Microsoft Windows 98\n第二版\n\n4.10.2222 A\n\n此产品已授权给：\n本机用户\n\n内存：64.0 MB\n系统资源：92% 可用\n文件系统：32 位',
    'info');
}
function openHelp(){
  var w = 560, h = 420, p = centerRect(w,h);
  var rec = createWindow({ title:'Windows 帮助', icon:'help', w:w, h:h, x:p.x, y:p.y });
  var c = el('div','content');
  c.style.cssText = 'background:#c0c0c0;display:flex;overflow:hidden;';
  var topics = el('div');
  topics.style.cssText = 'width:190px;flex:0 0 190px;background:#fff;border-right:1px solid #808080;padding:6px;font-size:12px;overflow:auto;';
  var view = el('div','ie-page');
  view.style.cssText = 'flex:1;background:#fff;overflow:auto;padding:16px;font-size:13px;line-height:1.8;';
  var items = [
    { t:'Windows 简介', h:'<h1>欢迎使用 Windows 98</h1><p>Windows 98 让计算机更易于使用，并把您的计算机与 Internet 连接起来。</p><ul><li>单击“开始”按钮可访问所有程序</li><li>双击桌面图标可打开对象</li><li>右键单击几乎任何对象可打开快捷菜单</li></ul>' },
    { t:'使用“开始”菜单', h:'<h1>使用“开始”菜单</h1><p>“开始”菜单包含您需要的所有命令：程序、文档、设置、查找、帮助和运行。</p><p>按 <b>Ctrl+Esc</b> 也可以打开“开始”菜单。</p>' },
    { t:'窗口操作', h:'<h1>窗口操作</h1><ul><li>拖动标题栏可移动窗口</li><li>拖动窗口右下角可调整大小</li><li>双击标题栏可最大化或还原</li><li>标题栏右侧按钮分别为最小化、最大化、关闭</li><li>按 <b>Alt+F4</b> 可关闭当前窗口</li></ul>' },
    { t:'使用文件与文件夹', h:'<h1>使用文件与文件夹</h1><p>双击“我的电脑”可浏览磁盘。双击文件夹可展开，双击文件可用关联程序打开。</p>' },
    { t:'键盘快捷键', h:'<h1>快捷键</h1><table style="font-size:13px"><tr><td style="padding:2px 12px">Alt+Tab</td><td>切换窗口</td></tr><tr><td style="padding:2px 12px">Alt+F4</td><td>关闭窗口</td></tr><tr><td style="padding:2px 12px">Ctrl+Esc</td><td>打开开始菜单</td></tr><tr><td style="padding:2px 12px">F5</td><td>刷新</td></tr><tr><td style="padding:2px 12px">F1</td><td>帮助</td></tr></table>' },
    { t:'疑难解答', h:'<h1>疑难解答</h1><p>如果程序没有响应，可按 Ctrl+Alt+Del 打开“关闭程序”对话框。</p>' }
  ];
  for(var i=0;i<items.length;i++){
    (function(it, idx){
      var row = el('div');
      row.style.cssText = 'padding:4px 6px;cursor:default;display:flex;gap:5px;align-items:center;';
      row.innerHTML = '<span style="width:16px;height:16px;display:inline-block">' + ICON('helpbook') + '</span><span>' + esc(it.t) + '</span>';
      row.addEventListener('click', function(){
        var all = topics.children;
        for(var j=0;j<all.length;j++){ all[j].style.background=''; all[j].style.color=''; }
        row.style.background = '#000080'; row.style.color = '#fff';
        view.innerHTML = it.h;
      });
      topics.appendChild(row);
      if(idx === 0) setTimeout(function(){ row.click(); }, 0);
    })(items[i], i);
  }
  c.appendChild(topics); c.appendChild(view);
  rec.body.appendChild(c);
  return rec;
}
function openWelcome(){
  var w = 480, h = 340, p = centerRect(w,h);
  var rec = createWindow({ title:'欢迎使用 Windows 98', icon:'computer', w:w, h:h, x:p.x, y:p.y });
  var c = el('div','content');
  c.style.cssText = 'background:#fff;display:flex;flex-direction:column;overflow:hidden;';
  c.innerHTML =
    '<div style="flex:1;display:flex;min-height:0">' +
    '<div style="width:150px;flex:0 0 150px;background:linear-gradient(180deg,#0b3a7a,#1f6fc0);color:#fff;padding:14px 10px;position:relative;">' +
      '<div style="font-size:15px;font-weight:bold;line-height:1.4">欢迎使用<br>Windows 98</div>' +
      '<div style="margin-top:12px;font-size:12px;opacity:.85;line-height:1.7">这是第一个为 Internet 设计的 Windows 操作系统。</div>' +
      '<div style="position:absolute;bottom:14px;font-size:11px;opacity:.75">Microsoft</div>' +
    '</div>' +
    '<div style="flex:1;padding:16px;font-size:12px;line-height:1.9;overflow:auto;">' +
      '<div style="font-weight:bold;margin-bottom:8px">您可以立即开始：</div>' +
      '<div>· <a data-act="register" style="color:#0000ee;text-decoration:underline;cursor:pointer">注册 Windows</a></div>' +
      '<div>· <a data-act="tour" style="color:#0000ee;text-decoration:underline;cursor:pointer">探索 Windows 98</a></div>' +
      '<div>· <a data-act="connect" style="color:#0000ee;text-decoration:underline;cursor:pointer">连接到 Internet</a></div>' +
      '<div>· <a data-act="maint" style="color:#0000ee;text-decoration:underline;cursor:pointer">维护计算机</a></div>' +
      '<hr style="border:0;border-top:1px solid #ccc;margin:12px 0">' +
      '<div style="color:#606060">提示：单击“开始”按钮，然后指向“程序”，即可找到记事本、画图、扫雷和纸牌等程序。</div>' +
      '<div style="margin-top:12px;display:flex;gap:6px">' +
        '<label style="display:flex;gap:4px;align-items:center"><input type="checkbox" id="welcomeChk" checked> 每次启动时显示此屏幕</label>' +
      '</div>' +
    '</div>' +
    '</div>';
  var row = el('div');
  row.style.cssText = 'display:flex;justify-content:flex-end;padding:0 10px 10px;background:#fff;';
  row.appendChild(button('关闭', function(){ closeWindow(rec); }));
  c.appendChild(row);
  rec.body.appendChild(c);
  c.addEventListener('click', function(e){
    var a = e.target.closest('a[data-act]');
    if(!a) return;
    var act = a.getAttribute('data-act');
    if(act === 'register') msgBox('注册向导','此模拟环境不需要注册。\n\n您的 Windows 已激活。','info');
    if(act === 'tour') msgBox('探索 Windows 98','请从“开始”菜单浏览各个程序。\n\n试试“附件”中的“画图”和“游戏”中的“扫雷”。','info');
    if(act === 'connect') msgBox('连接到 Internet','未检测到调制解调器。','error');
    if(act === 'maint') { runScanDisk(); }
  });
  sndDing();
  return rec;
}
function openShutdownDialog(mode){
  var w = 340, h = 250, p = centerRect(w,h);
  var isLogoff = mode === 'logoff';
  var rec = createWindow({
    title: isLogoff ? '注销 Windows' : '关闭 Windows', icon: isLogoff ? 'logoff' : 'shutdown',
    w:w, h:h, x:p.x, y:p.y, resizable:false, maximizable:false
  });
  var c = el('div','content');
  c.style.cssText = 'background:#c0c0c0;padding:16px;font-size:12px;display:flex;flex-direction:column;gap:10px;';
  c.innerHTML = '<div style="display:flex;gap:12px;align-items:flex-start">' +
    '<div style="width:32px;height:32px;flex:0 0 32px">' + ICON(isLogoff ? 'logoff' : 'shutdown') + '</div>' +
    '<div style="font-weight:bold;font-size:13px">' + (isLogoff ? '您确实要注销吗？' : '您想要做什么？') + '</div></div>';
  var opts = isLogoff
    ? [{ id:'logoff', t:'是，注销当前用户' }, { id:'no', t:'否' }]
    : [{ id:'standby', t:'将计算机转入睡眠状态(S)' }, { id:'shutdown', t:'关闭计算机(S)' },
       { id:'restart', t:'重新启动计算机(R)' }, { id:'dos', t:'重新启动计算机并切换到 MS-DOS 方式(M)' },
       { id:'no', t:'取消，返回到 Windows(C)' }];
  var boxes = [];
  for(var i=0;i<opts.length;i++){
    (function(o, idx){
      var lab = el('label');
      lab.style.cssText = 'display:flex;gap:7px;align-items:center;padding:2px 0;';
      var inp = document.createElement('input');
      inp.type = 'radio'; inp.name = 'shutopt';
      if(idx === 0) inp.checked = true;
      lab.appendChild(inp);
      lab.appendChild(document.createTextNode(o.t));
      c.appendChild(lab);
      boxes.push({ el:inp, id:o.id });
    })(opts[i], i);
  }
  var row = el('div');
  row.style.cssText = 'display:flex;justify-content:center;gap:8px;margin-top:auto;';
  row.appendChild(button('确定', function(){
    var sel = 'no';
    for(var i=0;i<boxes.length;i++) if(boxes[i].el.checked) sel = boxes[i].id;
    closeWindow(rec);
    if(sel === 'no') return;
    if(sel === 'logoff'){
      sndDing();
      setTimeout(function(){ msgBox('Windows','已注销。\n\n（为便于演示，已自动重新登录）','info'); }, 200);
      return;
    }
    if(sel === 'standby'){
      var ov = el('div');
      ov.style.cssText = 'position:fixed;inset:0;background:#000;z-index:97500;cursor:pointer;';
      ov.innerHTML = '<div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);color:#0a0;font-family:monospace;font-size:14px">计算机处于睡眠状态 — 单击唤醒</div>';
      ov.addEventListener('click', function(){ if(ov.parentNode) ov.parentNode.removeChild(ov); sndDing(); });
      document.body.appendChild(ov);
      return;
    }
    if(sel === 'dos'){
      desktop.style.opacity = '0';
      taskbar.style.opacity = '0';
      setTimeout(function(){
        var ov = el('div');
        ov.style.cssText = 'position:fixed;inset:0;background:#000;color:#c0c0c0;font-family:Consolas,monospace;font-size:14px;z-index:97600;padding:20px;white-space:pre-wrap;';
        ov.textContent = 'Windows 正在重新启动……\n\nMicrosoft(R) Windows 98\n   (C)Copyright Microsoft Corp 1981-1998.\n\nC:\\> _\n\n（本模拟环境不支持真正的 MS-DOS 模式，请刷新页面返回 Windows。）';
        document.body.appendChild(ov);
      }, 700);
      return;
    }
    doShutdown(sel);
  }, 80));
  row.appendChild(button('取消', function(){ closeWindow(rec); }, 80));
  c.appendChild(row);
  rec.body.appendChild(c);
  return rec;
}

/* ==================================================================
   28. 系统工具
   ================================================================== */
function runScanDisk(){
  var w = 400, h = 230, p = centerRect(w,h);
  var rec = createWindow({ title:'磁盘扫描程序', icon:'drive', w:w, h:h, x:p.x, y:p.y, resizable:false, maximizable:false });
  var c = el('div','content');
  c.style.cssText = 'background:#c0c0c0;padding:14px;font-size:12px;display:flex;flex-direction:column;gap:10px;';
  c.innerHTML = '<div>磁盘扫描程序正在检查 C: 盘的文件和文件夹……</div>';
  var bar = el('div','prog'); bar.style.width = '100%';
  c.appendChild(bar);
  var lbl = el('div','','已检查 0%');
  c.appendChild(lbl);
  rec.body.appendChild(c);
  var k = 0, total = 30;
  var t = setInterval(function(){
    k++;
    bar.innerHTML = '';
    for(var i=0;i<Math.round(k/total*30);i++) bar.appendChild(el('i'));
    lbl.textContent = '已检查 ' + Math.round(k/total*100) + '%';
    if(k >= total){
      clearInterval(t);
      lbl.textContent = '扫描完成。未发现错误。';
      sndDing();
      msgBox('磁盘扫描程序','磁盘扫描完成。\n\n未发现任何错误。','info');
    }
  }, 90);
  rec.onClose = function(){ clearInterval(t); };
  return rec;
}
function runDefrag(){
  var w = 420, h = 250, p = centerRect(w,h);
  var rec = createWindow({ title:'磁盘碎片整理程序', icon:'drive', w:w, h:h, x:p.x, y:p.y, resizable:false, maximizable:false });
  var c = el('div','content');
  c.style.cssText = 'background:#c0c0c0;padding:14px;font-size:12px;display:flex;flex-direction:column;gap:8px;';
  c.innerHTML = '<div>正在整理驱动器 C: 上的碎片……</div>';
  var map = el('div');
  map.style.cssText = 'display:grid;grid-template-columns:repeat(40,1fr);gap:1px;background:#000;padding:2px;height:120px;';
  var blocks = [];
  for(var i=0;i<400;i++){
    var b = el('div');
    b.style.background = Math.random() > 0.35 ? '#0000c0' : '#202020';
    map.appendChild(b); blocks.push(b);
  }
  c.appendChild(map);
  rec.body.appendChild(c);
  var k = 0;
  var t = setInterval(function(){
    for(var j=0;j<12;j++){
      var idx = Math.floor(Math.random()*blocks.length);
      blocks[idx].style.background = '#0000c0';
    }
    k++;
    if(k > 26){
      clearInterval(t);
      sndDing();
      msgBox('磁盘碎片整理程序','驱动器 C: 的碎片整理已完成。\n\n100% 完成。','info');
    }
  }, 100);
  rec.onClose = function(){ clearInterval(t); };
  return rec;
}

/* ==================================================================
   29. 全局键盘
   ================================================================== */
document.addEventListener('keydown', function(e){
  /* Alt+F4 关闭活动窗口 */
  if(e.altKey && e.key === 'F4'){
    e.preventDefault();
    if(ACTIVE) closeWindow(ACTIVE);
    return;
  }
  /* Ctrl+Esc 开始菜单 */
  if(e.ctrlKey && e.key === 'Escape'){
    e.preventDefault();
    toggleStart();
    return;
  }
  /* F1 帮助 */
  if(e.key === 'F1' && !e.ctrlKey && !e.altKey){
    e.preventDefault();
    openHelp();
    return;
  }
  /* Alt+Tab 切换窗口 */
  if(e.altKey && e.key === 'Tab'){
    e.preventDefault();
    var list = WINS.filter(function(w){ return !w.minimized; });
    if(list.length < 2) return;
    var idx = list.indexOf(ACTIVE);
    var next = list[(idx + 1) % list.length];
    focusWin(next);
    return;
  }
  if(e.key === 'Escape') closeAllMenus();
});

/* 任务栏时钟单击 */
clockEl.addEventListener('click', function(){
  var d = new Date();
  msgBox('日期/时间',
    d.getFullYear() + '年' + (d.getMonth()+1) + '月' + d.getDate() + '日\n' +
    WEEK[d.getDay()] + '\n' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()),
    'info');
});

/* ==================================================================
   30. 启动
   ================================================================== */
buildDesktopIcons();
buildStartMenu();
layoutDesktopIcons();

/* 调试/自动化测试入口 */
window.__T = {
  openNotepad:openNotepad, openCalc:openCalc, openPaint:openPaint, openMinesweeper:openMinesweeper,
  openSolitaire:openSolitaire, openWordpad:openWordpad, openExplorer:openExplorer, openMyComputer:openMyComputer,
  openNetwork:openNetwork, openRecycle:openRecycle, openBriefcase:openBriefcase, openPrinters:openPrinters,
  openDOS:openDOS, openIE:openIE, openOutlook:openOutlook, openControlPanel:openControlPanel,
  openProperties:openProperties, openTaskbarProps:openTaskbarProps, openFind:openFind, openRun:openRun,
  openHelp:openHelp, openWelcome:openWelcome, openShutdownDialog:openShutdownDialog, openAbout:openAbout,
  openDateTime:openDateTime, openSystemCpl:openSystemCpl, openAddRemove:openAddRemove,
  runScanDisk:runScanDisk, runDefrag:runDefrag, msgBox:msgBox, wins:WINS, fs:FS_ROOT, getNode:getNode
};


/* ============================================================
   第三版：视觉皮肤 / 启动画面 / 声音引擎 / 系统设置
   ============================================================ */

/* ---------- 1. 外观样式：按 Windows 98 真实度量重写 ---------- */
(function(){
  var css = [
  '/* === 基础字体与光标 === */',
  'html,body{font-family:"宋体",SimSun,Tahoma,"MS Sans Serif",sans-serif;font-size:12px;cursor:default;}',
  'body{cursor:url("data:image/svg+xml;utf8,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'13\' height=\'19\'%3E%3Cpath d=\'M1 1 L1 15 L4.5 11.5 L7 17 L9 16 L6.5 10.5 L11 10.5 Z\' fill=\'%23ffffff\' stroke=\'%23000000\' stroke-width=\'1\'/%3E%3C/svg%3E") 1 1, default;}',

  '/* === 桌面 === */',
  '#desktop{background:var(--deskbg,#008080);}',
  '#desktop.wallpaper{background-size:cover;background-position:center;background-repeat:no-repeat;}',
  '#desktop.wallpaper-tile{background-size:auto;background-repeat:repeat;}',

  '/* === 滚动条（16px，双色立体，带箭头） === */',
  '*::-webkit-scrollbar{width:16px;height:16px;}',
  '*::-webkit-scrollbar-track{background-color:#dfdfdf;background-image:linear-gradient(45deg,#ffffff 25%,transparent 25%,transparent 75%,#ffffff 75%),linear-gradient(45deg,#ffffff 25%,#c0c0c0 25%,#c0c0c0 75%,#ffffff 75%);background-size:2px 2px;background-position:0 0,1px 1px;}',
  '*::-webkit-scrollbar-thumb{background:#c0c0c0;border:1px solid;border-color:#ffffff #000000 #000000 #ffffff;box-shadow:inset -1px -1px 0 #808080,inset 1px 1px 0 #dfdfdf;}',
  '*::-webkit-scrollbar-button:single-button{background:#c0c0c0;border:1px solid;border-color:#ffffff #000000 #000000 #ffffff;box-shadow:inset -1px -1px 0 #808080,inset 1px 1px 0 #dfdfdf;height:16px;width:16px;display:block;}',
  '*::-webkit-scrollbar-button:single-button:vertical:decrement{background-image:url("data:image/svg+xml;utf8,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'16\' height=\'16\'%3E%3Cpath d=\'M8 4 L12 10 L4 10 Z\' fill=\'%23000\'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:center;}',
  '*::-webkit-scrollbar-button:single-button:vertical:increment{background-image:url("data:image/svg+xml;utf8,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'16\' height=\'16\'%3E%3Cpath d=\'M8 12 L4 6 L12 6 Z\' fill=\'%23000\'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:center;}',
  '*::-webkit-scrollbar-button:single-button:horizontal:decrement{background-image:url("data:image/svg+xml;utf8,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'16\' height=\'16\'%3E%3Cpath d=\'M4 8 L10 4 L10 12 Z\' fill=\'%23000\'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:center;}',
  '*::-webkit-scrollbar-button:single-button:horizontal:increment{background-image:url("data:image/svg+xml;utf8,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'16\' height=\'16\'%3E%3Cpath d=\'M12 8 L6 4 L6 12 Z\' fill=\'%23000\'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:center;}',
  '*::-webkit-scrollbar-corner{background:#c0c0c0;}',

  '/* === 窗口 === */',
  '.win{position:absolute;display:flex;flex-direction:column;background:#c0c0c0;border:1px solid #000;box-shadow:inset 1px 1px 0 #dfdfdf,inset -1px -1px 0 #000,3px 3px 0 rgba(0,0,0,.22);padding:3px;font-size:12px;}',
  '.win .tb{height:18px;display:flex;align-items:center;gap:3px;padding:0 2px 0 2px;background:linear-gradient(90deg,#000080 0%,#1084d0 100%);color:#fff;font-weight:700;letter-spacing:.4px;box-shadow:inset 1px 1px 0 #3b6fd4;}',
  '.win.blur .tb{background:linear-gradient(90deg,#808080 0%,#b5b5b5 100%);color:#dfdfdf;box-shadow:inset 1px 1px 0 #b5b5b5;}',
  '.win .tb .tbico{width:16px;height:16px;display:inline-flex;}',
  '.win .tb .tbico svg{width:16px;height:16px;}',
  '.win .tbtitle{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;}',
  '.win .tbbtns{display:flex;gap:2px;}',
  '.win .tbb{width:16px;height:14px;padding:0;background:#c0c0c0;border:1px solid;border-color:#ffffff #000000 #000000 #ffffff;box-shadow:inset -1px -1px 0 #808080,inset 1px 1px 0 #dfdfdf;position:relative;font-size:0;line-height:0;}',
  '.win .tbb:active{border-color:#000000 #ffffff #ffffff #000000;box-shadow:inset 1px 1px 0 #808080;}',
  '.win .tbb.min::before{content:"";position:absolute;left:3px;bottom:3px;width:7px;height:2px;background:#000;}',
  '.win .tbb.max::before{content:"";position:absolute;left:3px;top:3px;width:8px;height:7px;border:1px solid #000;border-top-width:2px;}',
  '.win .tbb.close::before,.win .tbb.close::after{content:"";position:absolute;left:4px;top:6px;width:8px;height:1.5px;background:#000;}',
  '.win .tbb.close::before{transform:rotate(45deg);}',
  '.win .tbb.close::after{transform:rotate(-45deg);}',

  '/* === 菜单 === */',
  '.menubar{display:flex;background:#c0c0c0;padding:1px 2px;border-bottom:1px solid #808080;box-shadow:0 1px 0 #fff;}',
  '.menubar .mi{padding:2px 8px;user-select:none;}',
  '.menubar .mi:hover,.menubar .mi.open{background:#000080;color:#fff;}',
  '.dropdown{position:fixed;z-index:9000;background:#c0c0c0;border:1px solid #000;padding:2px;box-shadow:2px 2px 0 rgba(0,0,0,.35),inset 1px 1px 0 #fff,inset -1px -1px 0 #808080;min-width:150px;}',
  '.dropdown .mrow{padding:3px 22px 3px 24px;position:relative;white-space:nowrap;cursor:default;}',
  '.dropdown .mrow:hover:not(.dis){background:#000080;color:#fff;}',
  '.dropdown .mrow.dis{color:#808080;text-shadow:1px 1px 0 #fff;}',
  '.dropdown .msep{height:2px;margin:3px 2px;border-top:1px solid #808080;border-bottom:1px solid #fff;}',
  '.dropdown .msub{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:0;height:0;border-left:4px solid currentColor;border-top:4px solid transparent;border-bottom:4px solid transparent;}',
  '.dropdown .mck{position:absolute;left:8px;top:3px;font-weight:700;}',

  '/* === 按钮 / 输入 / 分组框 === */',
  '.btn98{min-width:75px;height:23px;padding:0 10px;background:#c0c0c0;border:1px solid;border-color:#ffffff #000000 #000000 #ffffff;box-shadow:inset -1px -1px 0 #808080,inset 1px 1px 0 #dfdfdf;font-family:inherit;font-size:12px;color:#000;}',
  '.btn98:hover{background:#d0d0d0;}',
  '.btn98:active{border-color:#000000 #ffffff #ffffff #000000;box-shadow:inset 1px 1px 0 #808080;padding:1px 9px 0 11px;}',
  '.btn98:focus{outline:1px dotted #000;outline-offset:-4px;}',
  '.btn98:disabled{color:#808080;text-shadow:1px 1px 0 #fff;}',
  'input[type=text],input[type=number],textarea,select{font-family:inherit;font-size:12px;background:#fff;border:1px solid;border-color:#808080 #fff #fff #808080;box-shadow:inset 1px 1px 0 #000;padding:2px 3px;color:#000;}',
  'input[type=checkbox],input[type=radio]{width:13px;height:13px;vertical-align:-2px;}',
  'fieldset{border:1px solid #fff;border-top-color:#808080;border-left-color:#808080;margin:6px 0;padding:6px 8px;}',
  'legend{padding:0 4px;}',
  '.groupbox{border:1px solid #808080;border-top-color:#808080;box-shadow:1px 1px 0 #fff inset;padding:8px;margin:6px 0;}',

  '/* === 状态栏 === */',
  '.statusbar{display:flex;gap:2px;height:20px;background:#c0c0c0;border-top:1px solid #fff;padding-top:2px;}',
  '.statusbar .sp{border:1px solid;border-color:#808080 #fff #fff #808080;padding:0 5px;line-height:16px;overflow:hidden;white-space:nowrap;font-size:12px;}',

  '/* === 任务栏 === */',
  '#taskbar{height:28px;background:#c0c0c0;border-top:1px solid #dfdfdf;box-shadow:inset 0 1px 0 #fff;padding:2px 2px 2px 1px;gap:3px;}',
  '#startbtn{height:22px;font-weight:700;padding:0 6px 0 4px;gap:4px;}',
  '#startbtn svg{width:16px;height:16px;}',
  '#startbtn.on{border-color:#000000 #ffffff #ffffff #000000;box-shadow:inset 1px 1px 0 #808080;}',
  '#tasklist{gap:3px;}',
  '.taskbtn{max-width:160px;height:22px;background:#c0c0c0;border:1px solid;border-color:#ffffff #000000 #000000 #ffffff;box-shadow:inset -1px -1px 0 #808080,inset 1px 1px 0 #dfdfdf;padding:0 6px;font-size:12px;display:flex;align-items:center;gap:4px;overflow:hidden;white-space:nowrap;}',
  '.taskbtn.on{border-color:#000000 #ffffff #ffffff #000000;box-shadow:inset 1px 1px 0 #808080;background:repeating-linear-gradient(45deg,#c0c0c0 0 2px,#cfcfcf 2px 4px);font-weight:700;}',
  '.taskbtn svg{width:16px;height:16px;flex:0 0 auto;}',
  '#tray{border:1px solid;border-color:#808080 #fff #fff #808080;padding:0 4px;gap:4px;height:22px;display:flex;align-items:center;}',
  '#clock{font-size:12px;padding:0 2px;min-width:48px;text-align:center;}',

  '/* === 开始菜单 === */',
  '#startmenu{width:212px;background:#c0c0c0;border:1px solid #000;box-shadow:3px 3px 0 rgba(0,0,0,.3),inset 1px 1px 0 #fff,inset -1px -1px 0 #808080;padding:2px;display:none;border-top:none;}',
  '#startmenu.on{display:flex;}',
  '#startmenu .smbanner{width:24px;flex:0 0 24px;background:linear-gradient(to top,#000048 0%,#0a4f9c 55%,#0e69c6 100%);position:relative;overflow:hidden;}',
  '#startmenu .smbanner span{position:absolute;left:22px;bottom:8px;transform-origin:0 100%;transform:rotate(-90deg);color:#fff;font-size:15px;font-weight:700;white-space:nowrap;line-height:24px;display:block;}',
  '#startmenu .smitems{flex:1;padding-left:2px;}',
  '#startmenu .smrow{display:flex;align-items:center;gap:6px;padding:4px 8px 4px 4px;min-height:26px;}',
  '#startmenu .smrow:hover{background:#000080;color:#fff;}',
  '#startmenu .smrow svg{width:22px;height:22px;flex:0 0 auto;}',
  '#startmenu .smrow .sarrow{margin-left:auto;width:0;height:0;border-left:5px solid currentColor;border-top:5px solid transparent;border-bottom:5px solid transparent;}',
  '#startmenu .smsep{height:2px;margin:3px 2px;border-top:1px solid #808080;border-bottom:1px solid #fff;}',

  '/* === 桌面图标 === */',
  '.dicon{width:78px;padding:2px;text-align:center;user-select:none;}',
  '.dicon svg{width:32px;height:32px;filter:drop-shadow(1px 1px 0 rgba(0,0,0,.25));}',
  '.dicon .label{margin-top:3px;color:#fff;font-size:12px;line-height:13px;word-break:normal;overflow-wrap:break-word;text-shadow:1px 1px 1px #000;padding:1px 2px;display:inline-block;}',
  '.dicon.sel .label{background:#000080;outline:1px dotted #fff;text-shadow:none;}',
  '.dicon.sel svg{filter:drop-shadow(0 0 0 #000080) invert(.12);}',

  '/* === 启动画面 === */',
  '#boot{background:#000;}',
  '.bios{position:absolute;inset:0;background:#000;color:#c8c8c8;font-family:"MS-DOS",Consolas,"Courier New",monospace;font-size:16px;line-height:20px;padding:18px 24px;white-space:pre;letter-spacing:.6px;}',
  '.bios .amber{color:#f0b040;}',
  '.bios .cyan{color:#55d0e0;}',
  '.bios .white{color:#fff;}',
  '.splash2{position:absolute;inset:0;background:linear-gradient(180deg,#f4fbff 0%,#dcefff 42%,#a9d4f5 100%);display:none;align-items:center;justify-content:center;overflow:hidden;}',
  '.splash2.on{display:flex;}',
  '.splash2 .sky{position:absolute;inset:0;background:radial-gradient(120% 80% at 50% 8%,#ffffff 0%,#e8f5ff 55%,#c3e2fb 100%);}',
  '.splash2 .clouds{position:absolute;left:0;right:0;bottom:0;height:46%;pointer-events:none;}',
  '.splash2 .clouds i{position:absolute;background:#fff;border-radius:50%;filter:blur(9px);opacity:.9;}',
  '.splash2 .logo{position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;gap:10px;}',
  '.splash2 .flag{width:150px;height:120px;transform:perspective(420px) rotateY(-16deg) skewY(-6deg);display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr;gap:4px;animation:flagfloat 5s ease-in-out infinite;}',
  '.splash2 .flag i{display:block;}',
  '.splash2 .flag i:nth-child(1){background:#f14f21;}',
  '.splash2 .flag i:nth-child(2){background:#7eb900;}',
  '.splash2 .flag i:nth-child(3){background:#00a3f0;}',
  '.splash2 .flag i:nth-child(4){background:#ffb900;}',
  '@keyframes flagfloat{0%,100%{transform:perspective(420px) rotateY(-16deg) skewY(-6deg) translateY(0);}50%{transform:perspective(420px) rotateY(-11deg) skewY(-4deg) translateY(-6px);}}',
  '.splash2 .wordmark{text-align:center;line-height:1;}',
  '.splash2 .wordmark .ms{font-family:Arial,Helvetica,sans-serif;font-weight:700;font-size:20px;color:#404040;letter-spacing:.5px;}',
  '.splash2 .wordmark .w98{font-family:"Times New Roman",serif;font-size:52px;color:#1a1a1a;font-weight:400;letter-spacing:-1px;}',
  '.splash2 .wordmark .w98 b{font-weight:700;}',
  '.splash2 .copy{position:absolute;left:14px;bottom:10px;font-size:11px;color:#33546e;z-index:2;}',
  '.splash2 .band{position:absolute;left:0;right:0;bottom:0;height:7px;background:linear-gradient(90deg,#00a3f0,#7eb900,#ffb900,#f14f21,#00a3f0);background-size:200% 100%;animation:bandmove 3s linear infinite;z-index:1;}',
  '@keyframes bandmove{from{background-position:0 0;}to{background-position:200% 0;}}',
  '.splash2 .loading{position:absolute;right:16px;bottom:12px;font-size:11px;color:#33546e;z-index:2;}',

  '/* === 关机画面 === */',
  '#shutdown{background:#000;}',
  '#shutdown .big{color:#ffb000;font-family:"宋体",SimSun;font-size:22px;text-align:center;}',

  '/* === 通用内容区 === */',
  '.content{padding:6px;gap:6px;display:flex;flex-direction:column;flex:1;min-height:0;}',
  '.wbody{flex:1;display:flex;min-height:0;overflow:hidden;}',
  '.sunken{border:1px solid;border-color:#808080 #fff #fff #808080;box-shadow:inset 1px 1px 0 #000;}',
  '.tabpane{display:none;flex-direction:column;gap:6px;padding:8px;flex:1;}',
  '.tabpane.on{display:flex;}',
  '.tabs{display:flex;padding-left:2px;position:relative;top:1px;}',
  '.tab{background:#c0c0c0;border:1px solid;border-color:#fff #000 #c0c0c0 #fff;padding:3px 10px;margin-right:2px;border-radius:3px 3px 0 0;}',
  '.tab.on{border-bottom-color:#c0c0c0;font-weight:700;padding-top:4px;margin-top:-2px;}',
  '.prog{height:18px;background:#fff;border:1px solid;border-color:#808080 #fff #fff #808080;padding:1px;overflow:hidden;}',
  '.prog i{display:block;height:100%;background:repeating-linear-gradient(90deg,#000080 0 10px,#c0c0c0 10px 12px);}',
  '.efile{width:82px;padding:4px 2px;text-align:center;user-select:none;border:1px dotted transparent;}',
  '.efile svg{width:32px;height:32px;}',
  '.efile .label{margin-top:2px;font-size:12px;line-height:13px;overflow-wrap:break-word;}',
  '.efile.sel{background:#000080;color:#fff;}',
  '.efile.sel svg{filter:brightness(1.15);}'
  ].join('\n');

  var st = document.createElement('style');
  st.id = 'w98-skin-v3';
  st.textContent = css;
  document.head.appendChild(st);
})();

/* ---------- 2. 图标：重绘成更接近真机的 32×32 像素材质 ---------- */
(function(){
  var S = SVGS;
  S.computer = '<svg viewBox="0 0 32 32"><rect x="3" y="4" width="26" height="18" fill="#c8c8c8" stroke="#000"/><rect x="5" y="6" width="22" height="12" fill="#0a8a8a"/><rect x="5" y="6" width="22" height="12" fill="url(#g1)" opacity=".55"/><defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fe0e0"/><stop offset="1" stop-color="#046060"/></linearGradient></defs><rect x="13" y="22" width="6" height="4" fill="#a0a0a0" stroke="#000"/><rect x="8" y="26" width="16" height="3" fill="#c8c8c8" stroke="#000"/><rect x="4" y="5" width="24" height="1" fill="#fff" opacity=".8"/></svg>';
  S.recycle = '<svg viewBox="0 0 32 32"><path d="M7 10 H25 L23 29 H9 Z" fill="#cfd8dc" stroke="#000"/><path d="M7 10 H25 L24.2 15 H7.8 Z" fill="#e8eef1" stroke="#000"/><ellipse cx="16" cy="10" rx="9" ry="3" fill="#e8eef1" stroke="#000"/><path d="M12 14 L13 26 M16 14 L16 26 M20 14 L19 26" stroke="#4a7a8a" stroke-width="1.2"/><path d="M11 5 L21 5 L20 10 L12 10 Z" fill="#9aa7ad" stroke="#000"/><path d="M14 2 L18 2 L18 5 L14 5 Z" fill="#b8c4c9" stroke="#000"/></svg>';
  S.network = '<svg viewBox="0 0 32 32"><rect x="1" y="8" width="14" height="10" fill="#c8c8c8" stroke="#000"/><rect x="3" y="10" width="10" height="6" fill="#1369a8" stroke="#000"/><rect x="17" y="14" width="14" height="10" fill="#c8c8c8" stroke="#000"/><rect x="19" y="16" width="10" height="6" fill="#1369a8" stroke="#000"/><rect x="22" y="24" width="4" height="5" fill="#a0a0a0" stroke="#000"/><rect x="6" y="18" width="2" height="4" fill="#606060"/><rect x="6" y="22" width="19" height="2" fill="#606060"/></svg>';
  S.ie = '<svg viewBox="0 0 32 32"><ellipse cx="16" cy="17" rx="13" ry="11" fill="#1b6fb8"/><ellipse cx="16" cy="17" rx="9" ry="7.5" fill="#2f96e0"/><path d="M3 12 C7 6,25 6,29 12 L29 15 C22 9,10 9,3 15 Z" fill="#7fd0ff" opacity=".85"/><text x="16" y="23" font-size="15" font-family="Times New Roman" font-style="italic" font-weight="bold" fill="#fff" text-anchor="middle">e</text></svg>';
  S.folder = '<svg viewBox="0 0 32 32"><path d="M2 8 H13 L15 11 H30 V27 H2 Z" fill="#f5cf5c" stroke="#000"/><path d="M2 12 H30 V27 H2 Z" fill="#ffe07a" stroke="#000"/><path d="M3 12 H29 V14 H3 Z" fill="#fff3b8"/></svg>';
  S.folderopen = '<svg viewBox="0 0 32 32"><path d="M2 8 H13 L15 11 H28 V16 H2 Z" fill="#e0b84a" stroke="#000"/><path d="M2 16 H30 L26 27 H4 Z" fill="#ffe07a" stroke="#000"/></svg>';
  S.doc = '<svg viewBox="0 0 32 32"><path d="M7 2 H21 L26 7 V30 H7 Z" fill="#fff" stroke="#000"/><path d="M21 2 V7 H26" fill="#dcdcdc" stroke="#000"/><path d="M10 12 H23 M10 16 H23 M10 20 H23 M10 24 H18" stroke="#3a5f8f" stroke-width="1"/></svg>';
  S.notepad = '<svg viewBox="0 0 32 32"><rect x="6" y="2" width="20" height="28" fill="#fff" stroke="#000"/><rect x="6" y="2" width="4" height="28" fill="#c0c0c0" stroke="#000"/><path d="M12 8 H23 M12 12 H23 M12 16 H23 M12 20 H20" stroke="#4a6f9f" stroke-width="1"/><circle cx="8" cy="9" r="1" fill="#505050"/><circle cx="8" cy="16" r="1" fill="#505050"/><circle cx="8" cy="23" r="1" fill="#505050"/></svg>';
  S.paint = '<svg viewBox="0 0 32 32"><path d="M4 26 L10 20 L14 24 L8 30 Z" fill="#b0742f" stroke="#000"/><path d="M10 20 L22 8 L26 12 L14 24 Z" fill="#e0e0e0" stroke="#000"/><path d="M22 8 L25 5 L29 9 L26 12 Z" fill="#909090" stroke="#000"/><circle cx="9" cy="8" r="5" fill="#ff5050" stroke="#000"/><circle cx="17" cy="5" r="4" fill="#ffd040" stroke="#000"/><circle cx="25" cy="5" r="4" fill="#40a0ff" stroke="#000"/></svg>';
  S.calc = '<svg viewBox="0 0 32 32"><rect x="7" y="2" width="18" height="28" fill="#d8d8d8" stroke="#000"/><rect x="9" y="5" width="14" height="6" fill="#b8e0b8" stroke="#000"/><g fill="#a0a0a0" stroke="#000"><rect x="9" y="14" width="4" height="4"/><rect x="14" y="14" width="4" height="4"/><rect x="19" y="14" width="4" height="4"/><rect x="9" y="19" width="4" height="4"/><rect x="14" y="19" width="4" height="4"/><rect x="19" y="19" width="4" height="4"/><rect x="9" y="24" width="4" height="4"/><rect x="14" y="24" width="4" height="4"/><rect x="19" y="24" width="4" height="4"/></g></svg>';
  S.mine = '<svg viewBox="0 0 32 32"><rect x="4" y="6" width="24" height="22" fill="#c0c0c0" stroke="#000"/><circle cx="16" cy="17" r="7" fill="#000"/><path d="M16 4 V10 M16 12 V14" stroke="#000" stroke-width="2"/><path d="M14 11 L18 14 L14 16 Z" fill="#ffb000"/><circle cx="13.5" cy="15" r="1.3" fill="#fff"/></svg>';
  S.cards = '<svg viewBox="0 0 32 32"><g stroke="#000"><rect x="4" y="6" width="14" height="20" rx="1" fill="#fff" transform="rotate(-12 11 16)"/><rect x="13" y="5" width="14" height="20" rx="1" fill="#fff" transform="rotate(8 20 15)"/></g><text x="19" y="19" font-size="11" fill="#c00" font-family="Times New Roman" text-anchor="middle">A</text></svg>';
  S.dos = '<svg viewBox="0 0 32 32"><rect x="2" y="4" width="28" height="24" fill="#000" stroke="#000"/><text x="5" y="14" font-size="7" fill="#c0c0c0" font-family="monospace">C:\\&gt;</text><rect x="5" y="17" width="9" height="2" fill="#c0c0c0"/></svg>';
  S.drive = '<svg viewBox="0 0 32 32"><path d="M3 12 H29 V26 H3 Z" fill="#c8c8c8" stroke="#000"/><path d="M3 12 L7 6 H25 L29 12 Z" fill="#dfdfdf" stroke="#000"/><rect x="6" y="16" width="14" height="3" fill="#fff" stroke="#000"/><circle cx="25" cy="22" r="2" fill="#60c060" stroke="#000"/></svg>';
  S.floppy = '<svg viewBox="0 0 32 32"><rect x="4" y="4" width="24" height="24" fill="#3a3a3a" stroke="#000"/><rect x="9" y="4" width="14" height="12" fill="#c8c8c8" stroke="#000"/><rect x="15" y="6" width="4" height="8" fill="#606060"/><rect x="7" y="19" width="18" height="9" fill="#e8e8e8" stroke="#000"/><rect x="9" y="21" width="10" height="2" fill="#8fa8c0"/></svg>';
  S.find = '<svg viewBox="0 0 32 32"><circle cx="13" cy="13" r="8" fill="#cfe8ff" stroke="#000" stroke-width="2"/><path d="M19 19 L28 28" stroke="#000" stroke-width="3"/><path d="M9 13 H17 M13 9 V17" stroke="#3060a0"/></svg>';
  S.run = '<svg viewBox="0 0 32 32"><rect x="3" y="6" width="26" height="20" fill="#fff" stroke="#000"/><path d="M3 6 H29 V11 H3 Z" fill="#000080"/><text x="6" y="25" font-size="10" font-family="monospace" fill="#000">C:\\&gt;</text></svg>';
  S.help = '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" fill="#ffe680" stroke="#000"/><text x="16" y="24" font-size="18" font-family="Times New Roman" font-weight="bold" fill="#1a3a6a" text-anchor="middle">?</text></svg>';
  S.settings = '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="7" fill="#c0c0c0" stroke="#000"/><circle cx="16" cy="16" r="3" fill="#808080" stroke="#000"/><g fill="#b0b0b0" stroke="#000"><rect x="14" y="1" width="4" height="5"/><rect x="14" y="26" width="4" height="5"/><rect x="1" y="14" width="5" height="4"/><rect x="26" y="14" width="5" height="4"/></g></svg>';
  S.cpanel = '<svg viewBox="0 0 32 32"><rect x="3" y="5" width="26" height="22" fill="#dfdfdf" stroke="#000"/><g stroke="#000"><rect x="6" y="9" width="7" height="7" fill="#ff7070"/><rect x="15" y="9" width="7" height="7" fill="#70b0ff"/><rect x="6" y="18" width="7" height="6" fill="#a0e070"/><rect x="15" y="18" width="7" height="6" fill="#ffd060"/></g></svg>';
  S.printer = '<svg viewBox="0 0 32 32"><rect x="8" y="3" width="16" height="9" fill="#fff" stroke="#000"/><rect x="3" y="12" width="26" height="12" fill="#c0c0c0" stroke="#000"/><rect x="8" y="18" width="16" height="10" fill="#fff" stroke="#000"/><circle cx="25" cy="16" r="1.5" fill="#40c040"/></svg>';
  S.briefcase = '<svg viewBox="0 0 32 32"><rect x="3" y="10" width="26" height="18" fill="#8a6a3a" stroke="#000"/><path d="M11 10 V6 H21 V10" fill="none" stroke="#000" stroke-width="2"/><rect x="3" y="10" width="26" height="3" fill="#b08a50" stroke="#000"/><rect x="14" y="17" width="4" height="4" fill="#e0c060" stroke="#000"/></svg>';
  S.shutdown = '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="11" fill="#c8c8c8" stroke="#000"/><path d="M16 6 V15" stroke="#c00" stroke-width="3"/><path d="M11 10 A8 8 0 1 0 21 10" fill="none" stroke="#c00" stroke-width="3"/></svg>';
  S.time = '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="#fff" stroke="#000"/><path d="M16 16 V8 M16 16 L22 19" stroke="#000" stroke-width="2"/><circle cx="16" cy="16" r="1.5" fill="#000"/></svg>';
  S.media = '<svg viewBox="0 0 32 32"><rect x="2" y="9" width="28" height="16" fill="#c0c0c0" stroke="#000"/><circle cx="10" cy="17" r="4" fill="#404040" stroke="#000"/><circle cx="23" cy="17" r="4" fill="#404040" stroke="#000"/><rect x="14" y="13" width="5" height="8" fill="#e0e0e0" stroke="#000"/></svg>';
  S.regedit = '<svg viewBox="0 0 32 32"><rect x="4" y="4" width="24" height="24" fill="#fff" stroke="#000"/><path d="M4 4 H28 V9 H4 Z" fill="#000080"/><path d="M8 13 H12 V16 H8 Z M14 13 H18 V16 H14 Z" fill="#c0c0c0" stroke="#000"/><path d="M12 16 V20 M16 16 V20" stroke="#000"/><path d="M10 20 H12 V23 H10 Z M15 20 H17 V23 H15 Z" fill="#ffe680" stroke="#000"/></svg>';
  S.sysinfo = '<svg viewBox="0 0 32 32"><rect x="3" y="5" width="26" height="22" fill="#fff" stroke="#000"/><rect x="3" y="5" width="26" height="4" fill="#000080"/><path d="M6 12 H26 M6 16 H26 M6 20 H20" stroke="#606060"/></svg>';
  S.charmap = '<svg viewBox="0 0 32 32"><rect x="3" y="5" width="26" height="22" fill="#fff" stroke="#000"/><text x="7" y="20" font-size="10" fill="#000" font-family="宋体">Aあ中</text><text x="7" y="26" font-size="7" fill="#606060" font-family="宋体">Ω§±</text></svg>';
  S.volume = '<svg viewBox="0 0 32 32"><path d="M6 13 H11 L17 7 V25 L11 19 H6 Z" fill="#c0c0c0" stroke="#000"/><path d="M20 12 A6 6 0 0 1 20 20" fill="none" stroke="#000" stroke-width="1.6"/><path d="M23 9 A10 10 0 0 1 23 23" fill="none" stroke="#000" stroke-width="1.6"/></svg>';
  S.units = '<svg viewBox="0 0 32 32"><rect x="3" y="8" width="26" height="16" fill="#ffe680" stroke="#000"/><path d="M7 8 V14 M11 8 V12 M15 8 V14 M19 8 V12 M23 8 V14 M27 8 V12" stroke="#000"/></svg>';
  S.api = '<svg viewBox="0 0 32 32"><rect x="3" y="6" width="26" height="20" fill="#fff" stroke="#000"/><text x="6" y="16" font-size="9" font-family="monospace" fill="#000080">f(x)</text><path d="M6 20 H26 M6 23 H20" stroke="#808080"/></svg>';
})();

/* ---------- 3. 声音：主音量 + 混响 + 更多事件音 ---------- */
(function(){
  window.__snd = { level: 0.8 };
  var masterGain = null;

  sndStartup = function(){
    if(typeof muted !== 'undefined' && muted) return;
    var c = audioCtx(); if(!c) return;
    resumeAudio();
    var t0 = c.currentTime + 0.02;
    /* 温暖的和弦铺底 + 上行琶音，模仿 Win98 开机音的氛围 */
    var chord = [130.81, 261.63, 329.63, 392.00, 523.25];
    chord.forEach(function(f, i){
      var o = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
      o.type = i === 0 ? 'triangle' : 'sine';
      o.frequency.value = f;
      lp.type = 'lowpass'; lp.frequency.value = 2600;
      g.gain.setValueAtTime(0, t0 + i * 0.04);
      g.gain.linearRampToValueAtTime(0.075 * (i === 0 ? 1.2 : 1) * (window.__snd.level), t0 + 0.5 + i * 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.6);
      o.connect(lp); lp.connect(g); g.connect(c.destination);
      o.start(t0 + i * 0.04); o.stop(t0 + 3.8);
    });
    /* 尾部的清脆铃音 */
    [[1046.5, 0.9], [1318.5, 1.15], [1568.0, 1.4]].forEach(function(p){
      var o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.value = p[0];
      g.gain.setValueAtTime(0.0001, t0 + p[1]);
      g.gain.linearRampToValueAtTime(0.055 * window.__snd.level, t0 + p[1] + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + p[1] + 0.9);
      o.connect(g); g.connect(c.destination);
      o.start(t0 + p[1]); o.stop(t0 + p[1] + 1);
    });
  };

  sndShutdown = function(){
    if(typeof muted !== 'undefined' && muted) return;
    var c = audioCtx(); if(!c) return;
    resumeAudio();
    var t0 = c.currentTime + 0.02;
    [[523.25,0],[392.00,0.28],[329.63,0.56],[261.63,0.84]].forEach(function(p){
      var o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.value = p[0];
      g.gain.setValueAtTime(0.0001, t0 + p[1]);
      g.gain.linearRampToValueAtTime(0.07 * window.__snd.level, t0 + p[1] + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + p[1] + 1.5);
      o.connect(g); g.connect(c.destination);
      o.start(t0 + p[1]); o.stop(t0 + p[1] + 1.6);
    });
  };

  window.__playTone = function(freq, dur, type, vol){
    tone(freq, 0, dur || 0.12, type || 'square', (vol || 0.05) * window.__snd.level);
  };

  /* 各事件音，可按声音属性面板试听 */
  window.__sndEvents = {
    '启动 Windows': function(){ sndStartup(); },
    '关闭 Windows': function(){ sndShutdown(); },
    '默认提示音': function(){ sndDing(); },
    '错误': function(){ sndError(); },
    '菜单弹出': function(){ tone(1200, 0, 0.03, 'sine', 0.02); },
    '窗口最小化': function(){ tone(700, 0, 0.06, 'sine', 0.03, 500); },
    '窗口还原': function(){ tone(500, 0, 0.06, 'sine', 0.03, 760); },
    '新邮件通知': function(){ sndDing(); tone(1568, 0.14, 0.2, 'sine', 0.05); },
    '清空回收站': function(){ noiseBurst(0, 0.16, 0.05, 900); },
    '登录': function(){ tone(880, 0, 0.1, 'sine', 0.05); tone(1174.7, 0.1, 0.16, 'sine', 0.05); }
  };
})();

/* ---------- 4. 启动画面：BIOS 自检 → 蓝天白云 LOGO ---------- */
(function(){
  var bootEl = $('#boot');
  if(!bootEl) return;
  if(window.__RECOVERY_BOOT){ bootEl.style.display = 'none'; return; }

  bootEl.innerHTML =
    '<div class="bios" id="bios2"></div>' +
    '<div class="splash2" id="splash2">' +
      '<div class="sky"></div>' +
      '<div class="clouds" id="clouds2"></div>' +
      '<div class="logo">' +
        '<div class="flag"><i></i><i></i><i></i><i></i></div>' +
        '<div class="wordmark"><div class="ms">Microsoft</div><div class="w98"><b>Windows</b>98</div></div>' +
      '</div>' +
      '<div class="copy">版权所有 (C) Microsoft Corporation 1981-1998</div>' +
      '<div class="loading" id="bootload">正在启动……</div>' +
      '<div class="band"></div>' +
    '</div>';

  /* 云朵 */
  var cl = $('#clouds2');
  var clouds = [
    [3,72,180,42],[26,80,150,34],[46,68,220,50],[68,86,170,38],
    [12,88,260,56],[58,74,200,44],[84,90,190,40],[36,94,300,48]
  ];
  clouds.forEach(function(c, i){
    var e = document.createElement('i');
    e.style.left = c[0] + '%';
    e.style.bottom = (c[1] / 10 - 4) + '%';
    e.style.width = c[2] + 'px';
    e.style.height = c[3] + 'px';
    e.style.opacity = (0.55 + (i % 3) * 0.12).toFixed(2);
    cl.appendChild(e);
  });

  var biosLines = [
    ['Award Modular BIOS v4.51PG, An Energy Star Ally', ''],
    ['Copyright (C) 1984-98, Award Software, Inc.', ''],
    ['', ''],
    ['Intel 440BX AGPset BIOS for 6ABX2V Ver:1.0', ''],
    ['Pentium II/III CPU at 450MHz', 'cyan'],
    ['Memory Test : ', 'white'],
    ['', ''],
    ['Award Plug and Play BIOS Extension v1.0A', ''],
    ['Initialize Plug and Play Cards...', ''],
    ['PNP Init Completed', ''],
    ['', ''],
    ['Detecting IDE Primary Master  ... QUANTUM FIREBALL 6.4GB', ''],
    ['Detecting IDE Primary Slave   ... None', ''],
    ['Detecting IDE Secondary Master... CD-ROM 32X', ''],
    ['Detecting IDE Secondary Slave ... None', ''],
    ['', ''],
    ['Floppy Drive A: 1.44M, 3.5 in.', ''],
    ['Floppy Drive B: None', ''],
    ['', ''],
    ['BIOS ROM Checksum .......... Passed', ''],
    ['CMOS Battery Status ........ OK', ''],
    ['Hardware Monitor ........... Normal', ''],
    ['', ''],
    ['Press DEL to enter SETUP, ESC to skip memory test', 'amber'],
    ['', ''],
    ['Verifying DMI Pool Data ........', ''],
    ['Verifying DMI Pool Data ........ Update Success', ''],
    ['Boot From Hard Disk', 'white'],
    ['Starting Windows 98...', 'white']
  ];

  var biosBox = $('#bios2');
  var shown = 0;
  var memShown = 0;

  function memLine(){
    return 'Memory Test :    ' + ('      ' + memShown).slice(-6) + 'K OK';
  }

  function typeNext(){
    if(shown >= biosLines.length) return;
    var l = biosLines[shown];
    var text = l[0] === 'Memory Test : ' ? memLine() : l[0];
    var d = document.createElement('div');
    if(l[1]) d.className = l[1];
    d.textContent = text || '\u00a0';
    biosBox.appendChild(d);
    if(l[0] === 'Memory Test : '){
      var node = d;
      var iv = setInterval(function(){
        memShown += 8191;
        if(memShown >= 65535){ memShown = 65535; clearInterval(iv); }
        node.textContent = memLine();
        if(memShown === 65535) setTimeout(typeNext, 220);
      }, 26);
      shown++;
      return;
    }
    shown++;
    var delay = l[0] === '' ? 36 : (l[0].indexOf('Detecting') === 0 ? 110 : 62);
    if(shown >= biosLines.length){
      setTimeout(toSplash, 420);
      return;
    }
    setTimeout(typeNext, delay);
  }
  typeNext();

  var bootPhase = 0;
  function toSplash(){
    if(bootPhase >= 1) return;
    bootPhase = 1;
    biosBox.style.display = 'none';
    var sp = $('#splash2');
    if(!sp) return;
    sp.classList.add('on');
    var pct = 0, el2 = $('#bootload');
    var iv = setInterval(function(){
      if(!el2){ clearInterval(iv); return; }
      pct += 3 + Math.floor(Math.random() * 8);
      if(pct > 100) pct = 100;
      el2.textContent = '正在启动 Windows 98... ' + pct + '%';
      if(pct >= 100) clearInterval(iv);
    }, 120);
    setTimeout(function(){ finishBoot(); }, 5200);
  }
  setTimeout(function(){ if(!bootPhase) toSplash(); }, 9000);

  /* 点击/按键跳过 */
  function skip(){
    if(bootPhase >= 2) return;
    if(bootPhase === 0){
      bootPhase = 1;
      if(biosBox) biosBox.style.display = 'none';
      var sp = $('#splash2');
      if(sp) sp.classList.add('on');
    }
    bootPhase = 2;
    setTimeout(function(){ finishBoot(); }, 700);
  }
  bootEl.addEventListener('click', skip);

  /* 接管完成启动 */
  finishBoot = function(){
    var b = document.getElementById('boot');
    if(b && !b.classList.contains('off')){
      b.classList.add('off');
      setTimeout(function(){ if(b) b.style.display = 'none'; }, 320);
    }
    if(typeof desktop !== 'undefined' && desktop) desktop.classList.add('on');
    if(typeof taskbar !== 'undefined' && taskbar) taskbar.style.display = 'flex';
    playStartupWhenPossible();
    openWelcome();
  };
})();
/* ============================================================
   第三版：文件系统 / 剪贴板 / 回收站 / 注册表持久化
   ============================================================ */

/* ---------- 文件系统增强 ---------- */
(function(){
  /* 给 C 盘补充真实结构 */
  function childByName(node, name){
    if(!node || !node.children) return null;
    for(var i = 0; i < node.children.length; i++){
      if(node.children[i].name.toLowerCase() === String(name).toLowerCase()) return node.children[i];
    }
    return null;
  }
  function ensureDir(parent, name, icon){
    var n = childByName(parent, name);
    if(n) return n;
    var d = D(name, [], icon);
    parent.children.push(d);
    return d;
  }
  function ensureFile(parent, name, size, content){
    var n = childByName(parent, name);
    if(n) return n;
    var f = F(name, size, content);
    parent.children.push(f);
    return f;
  }

  var mydocs = ensureDir(FS_C, '我的文档', 'folder');
  ensureFile(mydocs, '欢迎.TXT', '1 KB', '欢迎使用 Windows 98！\r\n\r\n这是第三版模拟系统，全部界面使用简体中文。\r\n双击图标可以打开对应程序，右键可以查看属性。');
  ensureFile(mydocs, '工作报告.TXT', '3 KB', '1998 年度工作报告\r\n\r\n一、本年度完成的工作\r\n二、存在的问题\r\n三、下一年度计划\r\n');
  ensureFile(mydocs, '预算表.TXT', '2 KB', '项目\t预算(元)\t实际(元)\r\n硬件\t12000\t11800\r\n软件\t5600\t5600\r\n培训\t3000\t2600\r\n');
  ensureFile(mydocs, '图片1.BMP', '225 KB', '');
  ensureFile(mydocs, '日程.TXT', '1 KB', '12 月 10 日  上午 部门会议\r\n12 月 12 日  下午 客户拜访\r\n12 月 20 日  年度总结\r\n');

  var win = ensureDir(FS_C, 'Windows', 'folder');
  ensureFile(win, 'WIN.INI', '1 KB', '[windows]\r\nload=\r\nrun=\r\nNullPort=None\r\n\r\n[Desktop]\r\nWallpaper=(无)\r\nTileWallpaper=0\r\n');
  ensureFile(win, 'SYSTEM.INI', '2 KB', '[boot]\r\nshell=Explorer.exe\r\nsystem.drv=system.drv\r\n\r\n[386Enh]\r\ndevice=*vmm\r\n');
  ensureFile(win, 'NOTEPAD.EXE', '69 KB', '');
  ensureFile(win, 'CALC.EXE', '90 KB', '');
  ensureFile(win, 'PBRUSH.EXE', '356 KB', '');
  ensureFile(win, 'WINMINE.EXE', '119 KB', '');
  ensureFile(win, 'SOL.EXE', '182 KB', '');
  ensureFile(win, 'COMMAND.COM', '93 KB', '');
  ensureFile(win, 'EXPLORER.EXE', '202 KB', '');
  ensureFile(win, '注册表说明.TXT', '1 KB', '本系统的设置保存在浏览器 localStorage 中，键名前缀 w98.。\r\n可以用注册表编辑器查看和修改。');

  var pf = ensureDir(FS_C, 'Program Files', 'folder');
  var access = ensureDir(pf, '附件', 'folder');
  ensureFile(access, '记事本.TXT', '1 KB', '记事本说明文件');
  ensureFile(access, '计算器.TXT', '1 KB', '计算器说明文件');

  /* ---------- 路径解析 ---------- */
  function norm(p){
    if(p === null || p === undefined) return '';
    var s = String(p).replace(/\//g, '\\').replace(/\\+/g, '\\');
    if(s === '我的电脑' || s === '我的电脑\\') return '';
    return s.replace(/^\\+|\\+$/g, '');
  }

  function resolve(path){
    var p = norm(path);
    if(!p) return FS_ROOT;
    var parts = p.split('\\');
    var cur = FS_ROOT;
    var start = 0;
    /* 盘符：C: / D: / A: */
    if(/^[A-Za-z]:$/.test(parts[0])){
      var letter = parts[0].toUpperCase().charAt(0);
      var hit = null;
      for(var i = 0; i < FS_ROOT.children.length; i++){
        var c = FS_ROOT.children[i];
        if(c.drive === letter || c.name.indexOf('(' + letter + ':)') >= 0){ hit = c; break; }
      }
      if(!hit) return null;
      cur = hit;
      start = 1;
    }
    for(var k = start; k < parts.length; k++){
      var nm = parts[k];
      if(!nm) continue;
      var nx = null;
      if(cur.children){
        for(var j = 0; j < cur.children.length; j++){
          if(cur.children[j].name.toLowerCase() === nm.toLowerCase()){ nx = cur.children[j]; break; }
        }
      }
      if(!nx) return null;
      cur = nx;
    }
    return cur;
  }

  function resolveParent(path){
    var p = norm(path);
    var idx = p.lastIndexOf('\\');
    var parentPath2 = idx < 0 ? (p ? '' : '') : p.slice(0, idx);
    if(/^[A-Za-z]:$/.test(p)) parentPath2 = '';
    return { parent: resolve(parentPath2 || (p ? '' : '')), name: idx < 0 ? p : p.slice(idx + 1) };
  }

  function isDescendant(node, maybeChild){
    if(!node || !node.children) return false;
    for(var i = 0; i < node.children.length; i++){
      if(node.children[i] === maybeChild) return true;
      if(isDescendant(node.children[i], maybeChild)) return true;
    }
    return false;
  }

  window.__fs = {
    norm: norm,
    resolve: resolve,
    childByName: childByName,
    ensureDir: ensureDir,
    ensureFile: ensureFile,
    parentOf: function(path){
      var p = norm(path);
      var idx = p.lastIndexOf('\\');
      return idx < 0 ? '' : p.slice(0, idx);
    },
    addChild: function(path, node){ var n = resolve(path) || FS_ROOT; n.children = n.children || []; n.children.push(node); return node; },
    removeChild: function(path, name){
      var n = resolve(path);
      if(!n || !n.children) return null;
      for(var i = 0; i < n.children.length; i++){
        if(n.children[i].name.toLowerCase() === String(name).toLowerCase()){
          return n.children.splice(i, 1)[0];
        }
      }
      return null;
    },
    rename: function(node, newName){
      if(node) node.name = newName;
      return node;
    },
    clone: function(node){
      var o = {};
      for(var k in node){
        if(k === 'children'){
          o.children = node.children.map(function(c){ return window.__fs.clone(c); });
        } else o[k] = node[k];
      }
      return o;
    },
    moveTo: function(srcPath, destPath){
      var node = resolve(srcPath);
      if(!node) return false;
      var dest = resolve(destPath);
      if(!dest || !dest.children) return false;
      if(isDescendant(node, dest)) return false;
      var par = resolveParent(srcPath);
      if(!par.parent) return false;
      var i = par.parent.children.indexOf(node);
      if(i < 0) return false;
      par.parent.children.splice(i, 1);
      if(dest.children.some(function(c){ return c.name.toLowerCase() === node.name.toLowerCase(); })){
        node.name = window.__fs.uniqueName(dest, node.name);
      }
      dest.children.push(node);
      return true;
    },
    copyTo: function(srcPath, destPath){
      var node = resolve(srcPath);
      var dest = resolve(destPath);
      if(!node || !dest || !dest.children) return false;
      if(isDescendant(node, dest)) return false;
      var cp = window.__fs.clone(node);
      cp.name = window.__fs.uniqueName(dest, cp.name);
      dest.children.push(cp);
      return true;
    },
    uniqueName: function(parent, name){
      var base = name, ext = '';
      var dot = name.lastIndexOf('.');
      if(dot > 0){ base = name.slice(0, dot); ext = name.slice(dot); }
      var n = base + ' 的副本' + ext, k = 2;
      var exists = function(nm){
        return parent.children.some(function(c){ return c.name.toLowerCase() === nm.toLowerCase(); });
      };
      while(exists(n)){ n = base + ' 的副本 (' + k + ')' + ext; k++; }
      return n;
    },
    sizeOf: function(node){
      if(!node) return 0;
      if(node.type === 'file') return parseSize(node.size);
      var s = 0;
      (node.children || []).forEach(function(c){ s += window.__fs.sizeOf(c); });
      return s;
    }
  };

  function parseSize(t){
    if(typeof t === 'number') return t;
    var m = /([\d.]+)\s*(GB|MB|KB|B)?/i.exec(String(t || '0'));
    if(!m) return 0;
    var v = parseFloat(m[1]) || 0;
    var unit = (m[2] || 'B').toUpperCase();
    if(unit === 'KB') v *= 1024;
    else if(unit === 'MB') v *= 1048576;
    else if(unit === 'GB') v *= 1073741824;
    return Math.round(v);
  }
  window.__fs.parseSize = parseSize;

  function sizeText(bytes){
    if(bytes < 1024) return bytes + ' 字节';
    if(bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    if(bytes < 1073741824) return (bytes / 1048576).toFixed(1) + ' MB';
    return (bytes / 1073741824).toFixed(2) + ' GB';
  }
  window.__fs.sizeText = sizeText;

  /* 覆盖原始的 getNode / splitPath 兼容层 */
  getNode = function(path){ return resolve(path); };
  window.getNode = getNode;
  window.__getNode = getNode;
  splitPath = function(p){
    var s = norm(p);
    return s ? s.split('\\') : [];
  };
  parentPath = function(p){
    var s = norm(p);
    var i = s.lastIndexOf('\\');
    return i < 0 ? '' : s.slice(0, i);
  };
  childPath = function(p, name){
    var s = norm(p);
    return s ? s + '\\' + name : name;
  };

  /* ---------- 剪贴板 ---------- */
  window.__clip = { kind: null, payload: null };
  window.__setClip = function(kind, payload){
    window.__clip.kind = kind;
    window.__clip.payload = payload;
  };
  window.__getClip = function(kind){
    if(kind && window.__clip.kind !== kind) return null;
    return window.__clip.payload;
  };

  /* ---------- 回收站 ---------- */
  var RECYCLE = [];
  window.__recycle = {
    list: function(){ return RECYCLE; },
    push: function(node, fromPath){
      RECYCLE.push({ node: node, from: fromPath, time: Date.now(), size: window.__fs.sizeOf(node) });
      save();
    },
    restore: function(idx){
      var it = RECYCLE[idx];
      if(!it) return false;
      var dest = window.__fs.resolve(it.from) || FS_C;
      dest.children = dest.children || [];
      dest.children.push(it.node);
      RECYCLE.splice(idx, 1);
      save();
      return true;
    },
    remove: function(idx){ RECYCLE.splice(idx, 1); save(); },
    clear: function(){ RECYCLE.length = 0; save(); },
    load: function(){ RECYCLE = load().recycle || []; }
  };

  /* ---------- 设置持久化（模拟注册表存储） ---------- */
  var DEF = {
    wallpaper: '', wallpaperMode: 'stretch', scheme: '标准', screensaver: '无',
    screensaverWait: 5, clock: true, alwaysTop: true, autoHide: false, volume: 0.8,
    doubleClick: 500, keyRepeat: 30, dateOffset: 0, showDesktopIcons: true, taskbarTop: false
  };
  function load(){
    try { return JSON.parse(localStorage.getItem('w98.settings') || '{}'); } catch(e){ return {}; }
  }
  function save(){
    try {
      var o = load();
      o.recycle = RECYCLE;
      localStorage.setItem('w98.settings', JSON.stringify(o));
    } catch(e){}
  }
  window.__settings = {
    get: function(k){ var o = load(); return (k in o) ? o[k] : DEF[k]; },
    set: function(k, v){ var o = load(); o[k] = v; o.recycle = RECYCLE; localStorage.setItem('w98.settings', JSON.stringify(o)); },
    all: function(){ return load(); },
    def: DEF,
    save: save
  };

  RECYCLE = load().recycle || [];

  /* ---------- 文件关联 ---------- */
  openFileNode = function(node, path){
    if(!node) return;
    var uname = String(node.name || '').toUpperCase();
    if(window.__SYSAPPS && window.__SYSAPPS[uname]){
      sndOpen();
      try{ window.__SYSAPPS[uname](path, node); }
      catch(e){ msgBox('系统', '无法启动 ' + node.name + '：\n' + e.message, 'error'); }
      return;
    }
    var n = String(node.name).toUpperCase();
    var ext = n.indexOf('.') >= 0 ? n.slice(n.lastIndexOf('.')) : '';
    if(node.type === 'dir'){
      if(/^控制面板$/.test(node.name)){ openControlPanel(); return; }
      openExplorer(path); return;
    }
    sndOpen();
    if(ext === '.TXT' || ext === '.INI' || ext === '.LOG' || ext === '.BAT' || ext === '.CFG'){
      openNotepad(node.name, node.content || '', path);
    } else if(ext === '.BMP' || ext === '.JPG' || ext === '.GIF'){
      openPaintWith(path);
    } else if(ext === '.WAV' || ext === '.MID' || ext === '.MP3'){
      openMedia(path);
    } else if(ext === '.EXE' || ext === '.COM'){
      openRun(node.name.replace(/\.[^.]+$/, ''), true);
    } else if(ext === '.DOC' || ext === '.WRI'){
      openWordpad(node.content || '');
    } else if(ext === '.HTML' || ext === '.HTM'){
      openIE('http://localhost/' + node.name);
    } else if(ext === '.REG'){
      openRegedit();
    } else {
      msgBox('打开方式', 'Windows 无法打开这个文件：\r\n' + node.name + '\r\n\r\n请在“打开方式”对话框中选择程序。', 'warn');
    }
  };
  window.openFileNode = function(node, path){ return openFileNode(node, path); };

  fileIcon = function(node){
    if(!node) return 'doc';
    if(node.type === 'dir'){
      if(/回收站/.test(node.name)) return 'recycle';
      if(node.drive) return node.icon || 'drive';
      return node.icon || 'folder';
    }
    var n = String(node.name).toUpperCase();
    if(/\.TXT$|\.INI$|\.LOG$|\.BAT$/.test(n)) return 'notepad';
    if(/\.BMP$|\.JPG$|\.GIF$/.test(n)) return 'paint';
    if(/\.EXE$|\.COM$/.test(n)) return 'run';
    if(/\.WAV$|\.MID$|\.MP3$/.test(n)) return 'media';
    if(/\.HTML?$/.test(n)) return 'ie';
    if(/\.REG$/.test(n)) return 'regedit';
    return 'doc';
  };
})();
/* ============================================================
   第三版：通用对话框 + 记事本 + 计算器 + 画图 + 字符映射 + 时钟 + 日历
   ============================================================ */

/* ---------- 输入框对话框 ---------- */
function askText(title, label, def, onOk, opts){
  var o = opts || {};
  var w = o.w || 340, h = o.h || 150, p = centerRect(w, h);
  var rec = createWindow({ title: title, icon: o.icon || 'run', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
  var c = el('div', 'content');
  rec.body.appendChild(c);
  var row = el('div');
  row.style.cssText = 'display:flex;align-items:center;gap:6px;padding:8px 4px;';
  var lab = el('span', '', esc(label));
  var inp = document.createElement('input');
  inp.type = 'text';
  inp.value = def == null ? '' : def;
  inp.style.flex = '1';
  row.appendChild(lab); row.appendChild(inp);
  c.appendChild(row);
  var btns = el('div');
  btns.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;padding:4px;';
  var ok = button('确定', function(){
    var v = inp.value;
    closeWindow(rec);
    if(onOk) onOk(v);
  }, 70);
  var cancel = button('取消', function(){ closeWindow(rec); }, 70);
  btns.appendChild(ok); btns.appendChild(cancel);
  c.appendChild(btns);
  setTimeout(function(){ inp.focus(); inp.select(); }, 30);
  inp.addEventListener('keydown', function(e){
    if(e.key === 'Enter'){ e.preventDefault(); ok.click(); }
    if(e.key === 'Escape'){ e.preventDefault(); closeWindow(rec); }
  });
  return rec;
}

/* ============================================================
   记事本（真实读写文件系统）
   ============================================================ */
function openNotepad(title, text, path){
  var fileName = title || '无标题';
  var filePath = path || '';
  var rec = createWindow({ title: fileName + ' - 记事本', icon: 'notepad', w: 560, h: 420 });
  var c = el('div', 'content');
  c.style.padding = '0';
  c.style.gap = '0';
  rec.body.appendChild(c);

  var bar = el('div', 'menubar');
  c.appendChild(bar);

  var area = el('div');
  area.style.cssText = 'flex:1;display:flex;min-height:0;padding:2px;';
  var ta = document.createElement('textarea');
  ta.className = 'np-text';
  ta.style.cssText = 'flex:1;resize:none;border:1px solid;border-color:#808080 #fff #fff #808080;box-shadow:inset 1px 1px 0 #000;font-family:"宋体",SimSun,monospace;font-size:12px;line-height:16px;padding:2px 4px;white-space:pre;overflow:auto;';
  ta.value = text || '';
  area.appendChild(ta);
  c.appendChild(area);

  var status = el('div', 'statusbar');
  var s1 = el('div', 'sp', '行 1，列 1'); s1.style.flex = '1';
  var s2 = el('div', 'sp', '100%'); s2.style.width = '70px';
  status.appendChild(s1); status.appendChild(s2);
  c.appendChild(status);

  var dirty = false, wrap = false;

  function updateStatus(){
    var upto = ta.value.slice(0, ta.selectionStart);
    var line = upto.split('\n').length;
    var col = upto.length - upto.lastIndexOf('\n');
    s1.textContent = '行 ' + line + '，列 ' + col;
    var pct = ta.value.length ? Math.round(ta.selectionStart / ta.value.length * 100) : 100;
    s2.textContent = pct + '%';
    setWinTitle(rec, (dirty ? '*' : '') + fileName + ' - 记事本');
  }
  ta.addEventListener('keyup', updateStatus);
  ta.addEventListener('click', updateStatus);
  ta.addEventListener('input', function(){ dirty = true; updateStatus(); });

  function doSave(as){
    if(window.__saveTextFile2){
      window.__saveTextFile2({ path: filePath, name: fileName, content: ta.value, saveAs: as }, function(full, nm){
        filePath = full;
        fileName = nm;
        dirty = false;
        setWinTitle(rec, fileName + ' - 记事本');
        sndDing();
      });
      return;
    }
    var name = fileName;
    if(as || !filePath){
      askText('另存为', '文件名：', fileName === '无标题' ? '无标题.TXT' : fileName, function(v){
        if(!v) return;
        name = v;
        fileName = v;
        filePath = 'C:\\我的文档\\' + v;
        writeFile();
      });
      return;
    }
    writeFile();
    function writeFile(){
      var node = window.__fs.resolve(filePath);
      if(node && node.type === 'file'){
        node.content = ta.value;
        node.size = Math.max(1, Math.round(ta.value.length / 1024)) + ' KB';
      } else {
        window.__fs.addChild('C:\\我的文档', F(name, Math.max(1, Math.round(ta.value.length / 1024)) + ' KB', ta.value));
      }
      dirty = false;
      setWinTitle(rec, fileName + ' - 记事本');
      sndDing();
    }
  }

  function loadFile(){
    var w = 420, hgt = 340, p = centerRect(w, hgt);
    var dlg = createWindow({ title: '打开', icon: 'folderopen', w: w, h: hgt, x: p.x, y: p.y, resizable: false });
    var dc = el('div', 'content');
    dlg.body.appendChild(dc);
    var list = el('div', 'sunken');
    list.style.cssText = 'flex:1;overflow:auto;background:#fff;padding:3px;';
    var cur = 'C:\\我的文档';
    var addr = el('div', '', esc(cur));
    addr.style.cssText = 'padding:2px 4px;border:1px solid #808080;background:#fff;margin-bottom:4px;';
    dc.appendChild(addr); dc.appendChild(list);
    function render(){
      list.innerHTML = '';
      var node = window.__fs.resolve(cur);
      if(!node) return;
      addr.textContent = cur || '我的电脑';
      if(cur){
        var up = el('div', 'efile', ICON('folder', 32) + '<div class="label">..</div>');
        up.style.cssText = 'display:inline-block;vertical-align:top;';
        up.addEventListener('dblclick', function(){ cur = window.__fs.parentOf(cur); render(); });
        list.appendChild(up);
      }
      (node.children || []).forEach(function(ch){
        var item = el('div', 'efile', ICON(fileIcon(ch), 32) + '<div class="label">' + esc(ch.name) + '</div>');
        item.style.cssText = 'display:inline-block;vertical-align:top;';
        item.addEventListener('click', function(){
          var all = list.querySelectorAll('.efile');
          for(var i = 0; i < all.length; i++) all[i].classList.remove('sel');
          item.classList.add('sel');
        });
        item.addEventListener('dblclick', function(){
          if(ch.type === 'dir'){ cur = cur ? cur + '\\' + ch.name : ch.name; render(); }
          else {
            ta.value = ch.content || '';
            fileName = ch.name;
            filePath = cur + '\\' + ch.name;
            dirty = false;
            setWinTitle(rec, fileName + ' - 记事本');
            updateStatus();
            closeWindow(dlg);
          }
        });
        list.appendChild(item);
      });
    }
    render();
    var row = el('div');
    row.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;padding-top:4px;';
    row.appendChild(button('取消', function(){ closeWindow(dlg); }, 70));
    dc.appendChild(row);
  }

  function doFind(replace){
    var w = 380, h = replace ? 210 : 150, p = centerRect(w, h);
    var dlg = createWindow({ title: replace ? '替换' : '查找', icon: 'find', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
    var dc = el('div', 'content');
    dlg.body.appendChild(dc);
    var r1 = el('div'); r1.style.cssText = 'display:flex;gap:6px;align-items:center;';
    r1.appendChild(el('span', '', '查找内容：'));
    var q = document.createElement('input'); q.type = 'text'; q.style.flex = '1';
    r1.appendChild(q);
    dc.appendChild(r1);
    var r2 = null;
    if(replace){
      r2 = el('div'); r2.style.cssText = 'display:flex;gap:6px;align-items:center;';
      r2.appendChild(el('span', '', '替换为：'));
      var rep = document.createElement('input'); rep.type = 'text'; rep.style.flex = '1';
      r2.appendChild(rep);
      dc.appendChild(r2);
      r2._rep = rep;
    }
    var rr = el('div'); rr.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;padding-top:6px;';
    rr.appendChild(button('查找下一个', function(){
      var s = q.value; if(!s) return;
      var i = ta.value.indexOf(s, ta.selectionEnd || 0);
      if(i < 0){ sndError(); msgBox('记事本', '找不到 "' + s + '"', 'info'); return; }
      ta.focus(); ta.setSelectionRange(i, i + s.length);
      updateStatus();
    }, 90));
    if(replace){
      rr.appendChild(button('替换', function(){
        var s = q.value; if(!s) return;
        var sel = ta.value.slice(ta.selectionStart, ta.selectionEnd);
        if(sel === s){
          var st = ta.selectionStart;
          ta.value = ta.value.slice(0, st) + r2._rep.value + ta.value.slice(ta.selectionEnd);
          ta.setSelectionRange(st, st + r2._rep.value.length);
          dirty = true;
        }
        var i = ta.value.indexOf(s, ta.selectionEnd || 0);
        if(i >= 0) ta.setSelectionRange(i, i + s.length);
        updateStatus();
      }, 80));
      rr.appendChild(button('全部替换', function(){
        var s = q.value; if(!s) return;
        var n = ta.value.split(s).length - 1;
        ta.value = ta.value.split(s).join(r2._rep.value);
        dirty = true;
        updateStatus();
        msgBox('记事本', '已替换 ' + n + ' 处。', 'info');
      }, 90));
    }
    rr.appendChild(button('取消', function(){ closeWindow(dlg); }, 70));
    dc.appendChild(rr);
    setTimeout(function(){ q.focus(); }, 30);
  }

  function fontDialog(){
    var w = 360, h = 300, p = centerRect(w, h);
    var dlg = createWindow({ title: '字体', icon: 'settings', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
    var dc = el('div', 'content');
    dlg.body.appendChild(dc);
    var fonts = ['宋体', '黑体', '楷体', '仿宋', '幼圆', '隶书', 'Courier New', 'Times New Roman', 'Arial', 'Consolas'];
    var sizes = ['9', '10', '11', '12', '14', '16', '18', '20', '24', '28', '32', '36', '48'];
    function listBox(title, items, def){
      var wrap2 = el('div'); wrap2.style.cssText = 'display:flex;flex-direction:column;gap:2px;flex:1;';
      wrap2.appendChild(el('div', '', title));
      var box = el('div', 'sunken');
      box.style.cssText = 'height:150px;overflow:auto;background:#fff;padding:1px;';
      items.forEach(function(t){
        var row2 = el('div', '', esc(t));
        row2.style.cssText = 'padding:1px 4px;';
        if(t === def) row2.style.background = '#000080', row2.style.color = '#fff';
        row2.addEventListener('click', function(){
          var all = box.children;
          for(var i = 0; i < all.length; i++){ all[i].style.background = ''; all[i].style.color = ''; }
          row2.style.background = '#000080'; row2.style.color = '#fff';
          box._sel = t;
        });
        box.appendChild(row2);
      });
      box._sel = def;
      wrap2.appendChild(box);
      return wrap2;
    }
    var row3 = el('div'); row3.style.cssText = 'display:flex;gap:8px;';
    var b1 = listBox('字体：', fonts, '宋体');
    var b2 = listBox('大小：', sizes, '12');
    row3.appendChild(b1); row3.appendChild(b2);
    dc.appendChild(row3);
    var rr = el('div'); rr.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;';
    rr.appendChild(button('确定', function(){
      var f = b1.querySelector('.sunken')._sel || '宋体';
      var sz = b2.querySelector('.sunken')._sel || '12';
      ta.style.fontFamily = '"' + f + '", SimSun, monospace';
      ta.style.fontSize = sz + 'px';
      closeWindow(dlg);
    }, 70));
    rr.appendChild(button('取消', function(){ closeWindow(dlg); }, 70));
    dc.appendChild(rr);
  }

  function preview(){
    var w = 420, h = 380, p = centerRect(w, h);
    var dlg = createWindow({ title: '打印预览', icon: 'printer', w: w, h: h, x: p.x, y: p.y });
    var dc = el('div', 'content');
    dlg.body.appendChild(dc);
    var paper = el('div');
    paper.style.cssText = 'flex:1;background:#808080;padding:10px;overflow:auto;';
    var page = el('div');
    page.style.cssText = 'background:#fff;box-shadow:2px 2px 6px rgba(0,0,0,.4);padding:18px 16px;min-height:260px;white-space:pre-wrap;font-family:"宋体",SimSun;font-size:11px;line-height:15px;color:#000;';
    page.textContent = ta.value || '（空文档）';
    paper.appendChild(page);
    dc.appendChild(paper);
    var rr = el('div'); rr.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;';
    rr.appendChild(button('关闭', function(){ closeWindow(dlg); }, 70));
    dc.appendChild(rr);
  }

  attachMenuBar(rec, [
    { label: '文件', items: [
      { label: '新建', action: function(){ ta.value = ''; fileName = '无标题'; filePath = ''; dirty = false; setWinTitle(rec, '无标题 - 记事本'); updateStatus(); } },
      { label: '打开...', action: loadFile },
      { label: '保存', action: function(){ doSave(false); } },
      { label: '另存为...', action: function(){ doSave(true); } },
      { sep: true },
      { label: '页面设置...', action: function(){ msgBox('页面设置', '纸张大小：A4\r\n方向：纵向\r\n页边距：25.4 mm', 'info'); } },
      { label: '打印预览', action: preview },
      { label: '打印', action: function(){ msgBox('打印', '正在打印到 LPT1...\r\n\r\n文档已发送到打印机。', 'info'); } },
      { sep: true },
      { label: '退出', action: function(){ closeWindow(rec); } }
    ]},
    { label: '编辑', items: [
      { label: '撤销', action: function(){ ta.focus(); document.execCommand && document.execCommand('undo'); } },
      { sep: true },
      { label: '剪切', action: function(){ window.__setClip('text', ta.value.slice(ta.selectionStart, ta.selectionEnd)); document.execCommand('delete'); } },
      { label: '复制', action: function(){ window.__setClip('text', ta.value.slice(ta.selectionStart, ta.selectionEnd)); } },
      { label: '粘贴', action: function(){ var t = window.__getClip('text'); if(t == null) { sndError(); return; } ta.setRangeText(t, ta.selectionStart, ta.selectionEnd, 'end'); dirty = true; updateStatus(); } },
      { label: '删除', action: function(){ document.execCommand('delete'); } },
      { sep: true },
      { label: '全选', action: function(){ ta.focus(); ta.select(); } },
      { label: '时间/日期', action: function(){
        var d = new Date();
        var s = d.getHours() + ':' + pad2(d.getMinutes()) + ' ' + d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
        ta.setRangeText(s, ta.selectionStart, ta.selectionEnd, 'end');
      } },
      { sep: true },
      { label: '自动换行', action: function(){ wrap = !wrap; ta.style.whiteSpace = wrap ? 'pre-wrap' : 'pre'; } },
      { label: '设置字体...', action: fontDialog }
    ]},
    { label: '搜索', items: [
      { label: '查找...', action: function(){ doFind(false); } },
      { label: '查找下一个', action: function(){ var s = ta.value.slice(ta.selectionStart, ta.selectionEnd); } },
      { label: '替换...', action: function(){ doFind(true); } }
    ]},
    { label: '帮助', items: [
      { label: '帮助主题', action: openHelp },
      { label: '关于记事本', action: function(){ msgBox('关于记事本', 'Microsoft Windows 98\r\n记事本\r\n\r\n版本 4.10.1998', 'info'); } }
    ]}
  ]);

  updateStatus();
  setTimeout(function(){ ta.focus(); }, 60);
  return rec;
}

/* ============================================================
   计算器（标准型 / 科学型 / 内存）
   ============================================================ */
function openCalc(){
  var mode = 'std';
  var rec = createWindow({ title: '计算器', icon: 'calc', w: 272, h: 306, resizable: false, maximizable: false });
  var c = el('div', 'content');
  c.style.padding = '4px';
  rec.body.appendChild(c);

  var disp = el('div', 'calc-disp', '0.');
  disp.style.cssText = 'flex:0 0 22px;background:#fff;border:1px solid;border-color:#808080 #fff #fff #808080;box-shadow:inset 1px 1px 0 #000;text-align:right;padding:1px 4px;font-family:"宋体";font-size:13px;margin-bottom:4px;height:20px;line-height:20px;';
  c.appendChild(disp);

  var memEl = el('div', '', '');
  memEl.style.cssText = 'flex:0 0 14px;height:14px;font-size:11px;color:#000080;';
  c.appendChild(memEl);

  var grid = el('div');
  grid.style.cssText = 'display:grid;gap:3px;flex:1;';
  c.appendChild(grid);

  var acc = '0', pending = null, op = null, fresh = true, memory = 0;

  function show(){
    disp.textContent = acc;
    memEl.textContent = memory ? 'M' : '';
  }
  function num(d){
    if(fresh){ acc = d === '.' ? '0.' : d; fresh = false; }
    else {
      if(d === '.' && acc.indexOf('.') >= 0) return;
      if(acc === '0' && d !== '.') acc = d;
      else acc += d;
    }
    show();
  }
  function apply(a, b, o){
    a = parseFloat(a); b = parseFloat(b);
    switch(o){
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '/': return b === 0 ? 'ERR' : a / b;
      case '^': return Math.pow(a, b);
      case 'mod': return b === 0 ? 'ERR' : a % b;
    }
    return b;
  }
  function setOp(o){
    if(op && !fresh){ var r = apply(pending, acc, op); if(r === 'ERR'){ acc = '除数不能为零。'; fresh = true; op = null; show(); return; } acc = String(+r.toPrecision(12)); }
    pending = acc; op = o; fresh = true; show();
  }
  function equals(){
    if(op === null) return;
    var r = apply(pending, acc, op);
    acc = r === 'ERR' ? '除数不能为零。' : String(+r.toPrecision(12));
    op = null; fresh = true; show();
  }
  function unary(f){
    var v = parseFloat(acc);
    acc = String(f(v));
    fresh = true; show();
  }

  var stdKeys = [
    ['MC', function(){ memory = 0; show(); }], ['MR', function(){ acc = String(memory); fresh = true; show(); }],
    ['MS', function(){ memory = parseFloat(acc) || 0; show(); }], ['M+', function(){ memory += parseFloat(acc) || 0; show(); }],
    ['←', function(){ acc = acc.length > 1 ? acc.slice(0, -1) : '0'; show(); }], ['CE', function(){ acc = '0'; show(); }],
    ['C', function(){ acc = '0'; pending = null; op = null; fresh = true; show(); }], ['±', function(){ acc = String(-parseFloat(acc)); show(); }],
    ['7', function(){ num('7'); }], ['8', function(){ num('8'); }], ['9', function(){ num('9'); }], ['/', function(){ setOp('/'); }],
    ['4', function(){ num('4'); }], ['5', function(){ num('5'); }], ['6', function(){ num('6'); }], ['*', function(){ setOp('*'); }],
    ['1', function(){ num('1'); }], ['2', function(){ num('2'); }], ['3', function(){ num('3'); }], ['-', function(){ setOp('-'); }],
    ['0', function(){ num('0'); }], ['.', function(){ num('.'); }], ['=', equals], ['+', function(){ setOp('+'); }],
    ['√', function(){ unary(Math.sqrt); }], ['%', function(){ acc = String(parseFloat(acc) / 100); show(); }],
    ['1/x', function(){ unary(function(v){ return v === 0 ? NaN : 1 / v; }); }], ['x²', function(){ unary(function(v){ return v * v; }); }]
  ];

  var sciKeys = [
    ['sin', function(){ unary(function(v){ return Math.sin(v * Math.PI / 180); }); }],
    ['cos', function(){ unary(function(v){ return Math.cos(v * Math.PI / 180); }); }],
    ['tan', function(){ unary(function(v){ return Math.tan(v * Math.PI / 180); }); }],
    ['ln', function(){ unary(Math.log); }], ['log', function(){ unary(Math.log10); }],
    ['exp', function(){ unary(Math.exp); }], ['n!', function(){ unary(function(v){ return API98.ns.M.fact(v); }); }],
    ['π', function(){ acc = String(Math.PI); fresh = true; show(); }],
    ['x^y', function(){ setOp('^'); }], ['mod', function(){ setOp('mod'); }],
    ['INT', function(){ unary(Math.trunc); }], ['deg', function(){ acc = String(+((parseFloat(acc) * 180 / Math.PI)).toPrecision(10)); show(); }]
  ];

  function render(){
    grid.innerHTML = '';
    var keys = stdKeys;
    var cols = 4;
    if(mode === 'sci'){
      cols = 6;
      keys = sciKeys.concat(stdKeys);
    }
    grid.style.gridTemplateColumns = 'repeat(' + cols + ', 1fr)';
    grid.style.gridAutoRows = mode === 'sci' ? '19px' : '24px';
    keys.forEach(function(k){
      var b = el('button', 'btn98', k[0]);
      b.style.cssText = 'min-width:0;padding:0;font-size:12px;height:100%;';
      if(/^[0-9.]$/.test(k[0])) b.style.color = '#000080';
      if(k[0] === '=') b.style.fontWeight = '700';
      b.addEventListener('click', function(){ sndClick(); k[1](); });
      grid.appendChild(b);
    });
  }
  render();

  attachMenuBar(rec, [
    { label: '查看', items: [
      { label: '标准型', action: function(){ mode = 'std'; resizeCalc(268, 268); render(); } },
      { label: '科学型', action: function(){ mode = 'sci'; resizeCalc(430, 300); render(); } },
      { sep: true },
      { label: '显示数字分组', action: function(){ msgBox('计算器', '本版本按 12 位有效数字显示。', 'info'); } }
    ]},
    { label: '编辑', items: [
      { label: '复制', action: function(){ window.__setClip('text', acc); } },
      { label: '粘贴', action: function(){ var t = window.__getClip('text'); if(t){ acc = String(parseFloat(t) || 0); fresh = true; show(); } } }
    ]},
    { label: '帮助', items: [{ label: '关于计算器', action: function(){ msgBox('关于计算器', 'Microsoft Windows 98\r\n计算器\r\n版本 4.10.1998', 'info'); } }] }
  ]);

  function resizeCalc(w, h){
    rec.el.style.width = w + 'px';
    rec.el.style.height = h + 'px';
  }

  /* 键盘输入 */
  function onKey(e){
    if(!rec.el.isConnected) return;
    if(ACTIVE !== rec) return;
    var k = e.key;
    if(/^[0-9]$/.test(k)){ num(k); e.preventDefault(); }
    else if(k === '.'){ num('.'); e.preventDefault(); }
    else if(k === '+'){ setOp('+'); e.preventDefault(); }
    else if(k === '-'){ setOp('-'); e.preventDefault(); }
    else if(k === '*'){ setOp('*'); e.preventDefault(); }
    else if(k === '/'){ setOp('/'); e.preventDefault(); }
    else if(k === 'Enter' || k === '='){ equals(); e.preventDefault(); }
    else if(k === 'Backspace'){ acc = acc.length > 1 ? acc.slice(0, -1) : '0'; show(); e.preventDefault(); }
    else if(k === 'Escape'){ acc = '0'; pending = null; op = null; fresh = true; show(); e.preventDefault(); }
  }
  document.addEventListener('keydown', onKey);
  show();
  return rec;
}

/* ============================================================
   画图（撤销/重做、选区、文字、缩放、图像运算、存盘）
   ============================================================ */
function openPaint(){ return openPaintWith(''); }
function openPaintWith(filePath){
  var rec = createWindow({ title: (filePath ? filePath.split('\\').pop() : '未命名') + ' - 画图', icon: 'paint', w: 640, h: 480 });
  var CW = 560, CH = 380;

  var c = el('div', 'content');
  c.style.cssText = 'padding:2px;gap:2px;';
  rec.body.appendChild(c);

  var bar = el('div', 'menubar');
  c.appendChild(bar);

  var main = el('div');
  main.style.cssText = 'flex:1;display:flex;gap:2px;min-height:0;';
  c.appendChild(main);

  /* 左侧工具箱 */
  var tools = el('div');
  tools.style.cssText = 'width:56px;display:grid;grid-template-columns:1fr 1fr;gap:2px;align-content:start;';
  main.appendChild(tools);

  /* 中间画布 */
  var area = el('div');
  area.style.cssText = 'flex:1;overflow:auto;background:#808080;padding:4px;border:1px solid #808080;';
  var canvas = document.createElement('canvas');
  canvas.width = CW; canvas.height = CH;
  canvas.style.cssText = 'background:#fff;cursor:crosshair;image-rendering:pixelated;box-shadow:1px 1px 0 #000;';
  area.appendChild(canvas);
  main.appendChild(area);
  var ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, CW, CH);

  /* 调色板 */
  var pal = el('div');
  pal.style.cssText = 'display:flex;gap:6px;align-items:center;padding:2px;';
  var PALETTE = ['#000000','#808080','#800000','#808000','#008000','#008080','#000080','#800080',
                 '#ffffff','#c0c0c0','#ff0000','#ffff00','#00ff00','#00ffff','#0000ff','#ff00ff',
                 '#ff8080','#804000','#c0c0c0','#e0e0e0','#a0a0a0','#604020','#408080','#406040',
                 '#ffc0cb','#ffd700','#98fb98','#87ceeb'];
  var color = '#000000', size = 1, tool = 'pencil', zoom = 1;
  var down = false, startPt = null, snapshot = null, lastPt = null;
  var undoStack = [], redoStack = [];
  var selBox = null, textBox = null;

  PALETTE.forEach(function(hex){
    var s = el('div');
    s.style.cssText = 'width:14px;height:14px;border:1px solid #000;background:' + hex + ';';
    s.addEventListener('click', function(){
      color = hex;
      var all = pal.querySelectorAll('div');
      for(var i = 0; i < all.length; i++) all[i].style.outline = '';
      s.style.outline = '2px solid #000080';
    });
    pal.appendChild(s);
  });
  var custom = document.createElement('input');
  custom.type = 'color'; custom.value = '#000000';
  custom.style.cssText = 'width:26px;height:18px;padding:0;';
  custom.addEventListener('input', function(){ color = custom.value; });
  pal.appendChild(custom);
  c.appendChild(pal);

  /* 状态栏 */
  var status = el('div', 'statusbar');
  var st1 = el('div', 'sp', ''); st1.style.flex = '1';
  var st2 = el('div', 'sp', '缩放 100%'); st2.style.width = '110px';
  var st3 = el('div', 'sp', CW + ' × ' + CH); st3.style.width = '100px';
  status.appendChild(st1); status.appendChild(st2); status.appendChild(st3);
  c.appendChild(status);

  /* 工具按钮 */
  var TOOLS = [
    ['铅笔', 'pencil'], ['刷子', 'brush'], ['橡皮', 'eraser'], ['油漆桶', 'fill'],
    ['喷枪', 'spray'], ['直线', 'line'], ['矩形', 'rect'], ['椭圆', 'ellipse'],
    ['圆角', 'rrect'], ['选取', 'select'], ['文字', 'text'], ['取色', 'pick']
  ];
  TOOLS.forEach(function(t, i){
    var b = el('div', 'ptool', ICON('settings', 16));
    b.style.cssText = 'height:26px;display:flex;align-items:center;justify-content:center;font-size:11px;border:1px solid;border-color:' + (i === 0 ? '#000 #fff #fff #000' : '#fff #808080 #808080 #fff') + ';background:' + (i === 0 ? '#b8b8b8' : '#c0c0c0') + ';';
    b.textContent = t[0];
    b.title = t[0];
    b.addEventListener('click', function(){
      tool = t[1];
      var all = tools.children;
      for(var j = 0; j < all.length; j++){
        all[j].style.borderColor = '#fff #808080 #808080 #fff';
        all[j].style.background = '#c0c0c0';
      }
      b.style.borderColor = '#000 #fff #fff #000';
      b.style.background = '#b8b8b8';
      st1.textContent = t[0];
      sndClick();
    });
    tools.appendChild(b);
  });

  function pushUndo(){
    undoStack.push(ctx.getImageData(0, 0, CW, CH));
    if(undoStack.length > 16) undoStack.shift();
    redoStack.length = 0;
  }
  function restore(img){
    ctx.putImageData(img, 0, 0);
  }
  function doUndo(){
    if(!undoStack.length){ sndError(); return; }
    redoStack.push(ctx.getImageData(0, 0, CW, CH));
    restore(undoStack.pop());
  }
  function doRedo(){
    if(!redoStack.length){ sndError(); return; }
    undoStack.push(ctx.getImageData(0, 0, CW, CH));
    restore(redoStack.pop());
  }

  function pos(e){
    var r = canvas.getBoundingClientRect();
    var x = (e.clientX - r.left) / zoom, y = (e.clientY - r.top) / zoom;
    return { x: Math.round(clamp(x, 0, CW - 1)), y: Math.round(clamp(y, 0, CH - 1)) };
  }

  function flood(sx, sy, hex){
    var img = ctx.getImageData(0, 0, CW, CH), d = img.data;
    var idx = (sy * CW + sx) * 4;
    var tr = d[idx], tg = d[idx + 1], tb = d[idx + 2];
    var r = parseInt(hex.substr(1, 2), 16) || 0, g = parseInt(hex.substr(3, 2), 16) || 0, b = parseInt(hex.substr(5, 2), 16) || 0;
    if(tr === r && tg === g && tb === b) return;
    var stack = [sx + sy * CW], seen = new Uint8Array(CW * CH);
    while(stack.length){
      var p = stack.pop();
      if(seen[p]) continue;
      seen[p] = 1;
      var i4 = p * 4;
      if(d[i4] !== tr || d[i4+1] !== tg || d[i4+2] !== tb) continue;
      d[i4] = r; d[i4+1] = g; d[i4+2] = b;
      var x = p % CW, y = (p - x) / CW;
      if(x > 0) stack.push(p - 1);
      if(x < CW - 1) stack.push(p + 1);
      if(y > 0) stack.push(p - CW);
      if(y < CH - 1) stack.push(p + CW);
    }
    ctx.putImageData(img, 0, 0);
  }

  function drawLine(x1, y1, x2, y2){
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }

  canvas.addEventListener('mousedown', function(e){
    var p = pos(e);
    if(tool === 'pick'){
      var d = ctx.getImageData(p.x, p.y, 1, 1).data;
      color = '#' + [d[0], d[1], d[2]].map(function(v){ return ('0' + v.toString(16)).slice(-2); }).join('');
      custom.value = color;
      return;
    }
    if(tool === 'fill'){ pushUndo(); flood(p.x, p.y, color); return; }
    if(tool === 'text'){
      askText('文字工具', '输入文字：', '', function(v){
        if(!v) return;
        pushUndo();
        ctx.fillStyle = color;
        ctx.font = (size * 6 + 6) + 'px "宋体", SimSun';
        ctx.fillText(v, p.x, p.y);
      });
      return;
    }
    pushUndo();
    down = true; startPt = p; lastPt = p;
    snapshot = ctx.getImageData(0, 0, CW, CH);
    ctx.strokeStyle = color; ctx.fillStyle = color;
    ctx.lineWidth = size; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if(tool === 'pencil' || tool === 'brush' || tool === 'eraser'){
      if(tool === 'eraser'){ ctx.strokeStyle = '#ffffff'; ctx.lineWidth = size * 6 + 4; }
      if(tool === 'brush') ctx.lineWidth = size * 3 + 1;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 0.1, p.y + 0.1); ctx.stroke();
    }
    if(tool === 'spray'){
      for(var i = 0; i < 18; i++){
        var a = Math.random() * Math.PI * 2, rr = Math.random() * 8;
        ctx.fillRect(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr, 1, 1);
      }
    }
  });

  canvas.addEventListener('mousemove', function(e){
    var p = pos(e);
    st1.textContent = p.x + ',' + p.y;
    if(!down) return;
    ctx.strokeStyle = color; ctx.fillStyle = color;
    ctx.lineWidth = size; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if(tool === 'pencil' || tool === 'brush' || tool === 'eraser'){
      if(tool === 'eraser'){ ctx.strokeStyle = '#ffffff'; ctx.lineWidth = size * 6 + 4; }
      if(tool === 'brush') ctx.lineWidth = size * 3 + 1;
      drawLine(lastPt.x, lastPt.y, p.x, p.y);
      lastPt = p;
    } else if(tool === 'spray'){
      for(var i = 0; i < 18; i++){
        var a = Math.random() * Math.PI * 2, rr = Math.random() * 8;
        ctx.fillRect(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr, 1, 1);
      }
    } else if(tool === 'line'){
      restore(snapshot);
      ctx.strokeStyle = color; ctx.lineWidth = size;
      drawLine(startPt.x, startPt.y, p.x, p.y);
    } else if(tool === 'rect' || tool === 'rrect' || tool === 'ellipse'){
      restore(snapshot);
      ctx.strokeStyle = color; ctx.lineWidth = size;
      var x = Math.min(startPt.x, p.x), y = Math.min(startPt.y, p.y);
      var w = Math.abs(p.x - startPt.x), h = Math.abs(p.y - startPt.y);
      ctx.beginPath();
      if(tool === 'rect') ctx.rect(x, y, w, h);
      else if(tool === 'rrect' && ctx.roundRect) ctx.roundRect(x, y, w, h, 8);
      else if(tool === 'ellipse') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      else ctx.rect(x, y, w, h);
      ctx.stroke();
    } else if(tool === 'select'){
      restore(snapshot);
      ctx.strokeStyle = '#000080'; ctx.lineWidth = 1; ctx.setLineDash([3, 2]);
      ctx.strokeRect(startPt.x, startPt.y, p.x - startPt.x, p.y - startPt.y);
      ctx.setLineDash([]);
    }
  });

  document.addEventListener('mouseup', function(e){
    if(!down) return;
    down = false;
    if(tool === 'select'){
      var p = pos(e);
      selBox = {
        x: Math.min(startPt.x, p.x), y: Math.min(startPt.y, p.y),
        w: Math.abs(p.x - startPt.x), h: Math.abs(p.y - startPt.y)
      };
      if(selBox.w > 2 && selBox.h > 2){
        ctx.strokeStyle = '#000080'; ctx.setLineDash([3, 2]);
        ctx.strokeRect(selBox.x, selBox.y, selBox.w, selBox.h);
        ctx.setLineDash([]);
      }
    }
  });

  function setZoom(z){
    zoom = z;
    canvas.style.width = (CW * z) + 'px';
    canvas.style.height = (CH * z) + 'px';
    st2.textContent = '缩放 ' + (z * 100) + '%';
  }

  function copySel(){
    if(!selBox) { sndError(); return; }
    var img = ctx.getImageData(selBox.x, selBox.y, selBox.w, selBox.h);
    window.__setClip('image', img);
    st1.textContent = '已复制选区 ' + selBox.w + '×' + selBox.h;
  }
  function pasteSel(){
    var img = window.__getClip('image');
    if(!img){ sndError(); return; }
    pushUndo();
    ctx.putImageData(img, 8, 8);
    st1.textContent = '已粘贴到 (8,8)';
  }
  function cutSel(){
    if(!selBox){ sndError(); return; }
    copySel();
    pushUndo();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(selBox.x, selBox.y, selBox.w, selBox.h);
  }
  function clearAll(){
    pushUndo();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, CW, CH);
  }

  function flip(h){
    pushUndo();
    var img = ctx.getImageData(0, 0, CW, CH);
    var out = ctx.createImageData(CW, CH);
    for(var y = 0; y < CH; y++){
      for(var x = 0; x < CW; x++){
        var sx2 = h ? (CW - 1 - x) : x;
        var sy2 = h ? y : (CH - 1 - y);
        var si = (sy2 * CW + sx2) * 4, di = (y * CW + x) * 4;
        out.data[di] = img.data[si];
        out.data[di+1] = img.data[si+1];
        out.data[di+2] = img.data[si+2];
        out.data[di+3] = 255;
      }
    }
    ctx.putImageData(out, 0, 0);
  }
  function invert(){
    pushUndo();
    var img = ctx.getImageData(0, 0, CW, CH), d = img.data;
    for(var i = 0; i < d.length; i += 4){ d[i] = 255 - d[i]; d[i+1] = 255 - d[i+1]; d[i+2] = 255 - d[i+2]; }
    ctx.putImageData(img, 0, 0);
  }
  function rotate90(){
    pushUndo();
    var tmp = document.createElement('canvas');
    tmp.width = CH; tmp.height = CW;
    tmp.getContext('2d').drawImage(canvas, 0, 0);
    var nw = CH, nh = CW;
    CW = nw; CH = nh;
    canvas.width = CW; canvas.height = CH;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, CW, CH);
    ctx.save(); ctx.translate(CW, 0); ctx.rotate(Math.PI / 2);
    ctx.drawImage(tmp, 0, 0);
    ctx.restore();
    st3.textContent = CW + ' × ' + CH;
    setZoom(zoom);
  }
  function stretchDialog(){
    var w = 320, h = 190, p = centerRect(w, h);
    var dlg = createWindow({ title: '拉伸和扭曲', icon: 'paint', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
    var dc = el('div', 'content');
    dlg.body.appendChild(dc);
    var r1 = el('div'); r1.style.cssText = 'display:flex;gap:6px;align-items:center;';
    r1.appendChild(el('span', '', '水平 %：'));
    var hx = document.createElement('input'); hx.type = 'number'; hx.value = '100'; hx.style.width = '60px';
    r1.appendChild(hx);
    dc.appendChild(r1);
    var r2 = el('div'); r2.style.cssText = 'display:flex;gap:6px;align-items:center;';
    r2.appendChild(el('span', '', '垂直 %：'));
    var vy = document.createElement('input'); vy.type = 'number'; vy.value = '100'; vy.style.width = '60px';
    r2.appendChild(vy);
    dc.appendChild(r2);
    var rr = el('div'); rr.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;padding-top:8px;';
    rr.appendChild(button('确定', function(){
      var sx2 = parseFloat(hx.value) / 100 || 1, sy2 = parseFloat(vy.value) / 100 || 1;
      pushUndo();
      var img = ctx.getImageData(0, 0, CW, CH);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, CW, CH);
      ctx.save();
      ctx.scale(sx2, sy2);
      var tmp = document.createElement('canvas');
      tmp.width = CW; tmp.height = CH;
      tmp.getContext('2d').putImageData(img, 0, 0);
      ctx.drawImage(tmp, 0, 0);
      ctx.restore();
      closeWindow(dlg);
    }, 70));
    rr.appendChild(button('取消', function(){ closeWindow(dlg); }, 70));
    dc.appendChild(rr);
  }

  function save(as){
    var data = canvas.toDataURL('image/png');
    var name = (filePath ? filePath.split('\\').pop() : '未命名.PNG');
    var TDIR = 'C:\\WINDOWS\\Desktop';
    function doWrite(nm){
      var node = filePath ? window.__fs.resolve(filePath) : null;
      var size = Math.round(data.length * 0.75 / 1024) + ' KB';
      if(node && node.type === 'file'){ node.content = data; node.size = size; node.mtime = Date.now(); }
      else {
        filePath = TDIR + '\\' + nm;
        window.__fs.addChild(TDIR, F(nm, size, data));
        try { getNode(filePath).mtime = Date.now(); } catch(e){}
      }
      if(window.__snapFS) setTimeout(window.__snapFS, 400);
      if(window.__deskRefresh) setTimeout(window.__deskRefresh, 80);
      setWinTitle(rec, nm + ' - 画图');
      sndDing();
    }
    if(as || !filePath){
      askText('另存为', '文件名（保存到桌面）：', name, function(v){
        if(!v) return;
        if(!/\.(bmp|png|jpg)$/i.test(v)) v += '.PNG';
        filePath = TDIR + '\\' + v;
        doWrite(v);
      });
    } else doWrite(name);
  }

  if(filePath){
    var node0 = window.__fs.resolve(filePath);
    if(node0 && node0.content && node0.content.indexOf('data:image') === 0){
      var im = new Image();
      im.onload = function(){ ctx.drawImage(im, 0, 0, CW, CH); };
      im.src = node0.content;
    }
  }

  attachMenuBar(rec, [
    { label: '文件', items: [
      { label: '新建', action: function(){ clearAll(); filePath = ''; setWinTitle(rec, '未命名 - 画图'); } },
      { label: '打开...', action: function(){ openExplorer('C:\\我的文档'); } },
      { label: '保存', action: function(){ save(false); } },
      { label: '另存为...', action: function(){ save(true); } },
      { sep: true },
      { label: '退出', action: function(){ closeWindow(rec); } }
    ]},
    { label: '编辑', items: [
      { label: '撤销', action: doUndo },
      { label: '重复', action: doRedo },
      { sep: true },
      { label: '剪切', action: cutSel },
      { label: '复制', action: copySel },
      { label: '粘贴', action: pasteSel },
      { sep: true },
      { label: '清除图像', action: clearAll }
    ]},
    { label: '查看', items: [
      { label: '缩放 100%', action: function(){ setZoom(1); } },
      { label: '缩放 200%', action: function(){ setZoom(2); } },
      { label: '缩放 400%', action: function(){ setZoom(4); } },
      { label: '缩放 800%', action: function(){ setZoom(8); } },
      { sep: true },
      { label: '显示状态栏', action: function(){ status.style.display = status.style.display === 'none' ? 'flex' : 'none'; } }
    ]},
    { label: '图像', items: [
      { label: '翻转/旋转...', action: function(){
        var w = 300, h = 170, p = centerRect(w, h);
        var dlg = createWindow({ title: '翻转和旋转', icon: 'paint', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
        var dc = el('div', 'content');
        dlg.body.appendChild(dc);
        dc.appendChild(button('水平翻转', function(){ flip(true); closeWindow(dlg); }, 110));
        dc.appendChild(button('垂直翻转', function(){ flip(false); closeWindow(dlg); }, 110));
        dc.appendChild(button('旋转 90 度', function(){ rotate90(); closeWindow(dlg); }, 110));
        dc.appendChild(button('取消', function(){ closeWindow(dlg); }, 80));
      } },
      { label: '拉伸/扭曲...', action: stretchDialog },
      { label: '反色', action: invert },
      { sep: true },
      { label: '清除图像', action: clearAll }
    ]},
    { label: '帮助', items: [{ label: '关于画图', action: function(){ msgBox('关于画图', 'Microsoft Windows 98\r\n画图\r\n版本 4.10.1998', 'info'); } }] }
  ]);

  setZoom(1);
  st1.textContent = '铅笔';
  return rec;
}

/* ============================================================
   字符映射表
   ============================================================ */
function openCharMap(){
  var rec = createWindow({ title: '字符映射表', icon: 'charmap', w: 520, h: 400 });
  var c = el('div', 'content');
  rec.body.appendChild(c);

  var fonts = ['宋体', '黑体', '楷体', 'Courier New', 'Times New Roman', 'Arial', 'Symbol'];
  var blocks = {
    '基本拉丁字母': ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~',
    '拉丁补充': '¡¢£¤¥¦§¨©ª«¬®¯°±²³´µ¶·¸¹º»¼½¾¿×÷',
    '希腊字母': 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩαβγδεζηθικλμνξοπρστυφχψω',
    '西里尔字母': 'АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдежзийклмнопрстуфхцчшщъыьэюя',
    '数学运算符': '∀∂∃∅∇∈∉∋∏∑−∗√∝∞∠∧∨∩∪∫∴∼≅≈≠≡≤≥⊂⊃⊄⊆⊇⊕⊗⊥⋅',
    '制表符': '─│┌┐└┘├┤┬┴┼═║╔╗╚╝╠╣╦╩╬░▒▓█▀▄',
    '中文标点': '、。〈〉《》「」『』【】〔〕〖〗〘〙〚〛〜〝〞〟〰〾〿‘’“”…‧﹏',
    '常用汉字': '的一是不了在人有我他这个们中来上大为和国地到以说时要就出会可也你对生能而子那得于着下自之年过发后作里用道行所然家种事成方多经么去法学如都同现当没动面起看定天分还进好小部其些主样理心她本前开但因只从想实日军者意无力它与长把机十民第公此已工使情明性知全三又关点正业外将两高间由问很最重并物手应战向头文体政美相见被利什二等产或新己制身果加西斯月话合回特代内信表化老给世位次度门任常先海通教儿原东声提立及比员解水名真论处走义各入几口认条平系气题活尔更别打女变四神总何电数安少报才结反受目太量再感建务做接必场件计管期市直德资命山金指克许统区保至队形社便空决治展马科司五基眼书非则听白却界达光放强即像难且权思王象完设式色路记南品住告类求据程北边死张该交规万取拉格望觉术领共确传师观清今切院让识候带导争运笑飞风步改收根干造言联持组每济车亲极林服快办议往元英士证近失转夫令准布始怎呢存未远叫台单影具罗字爱击流备兵连调深商算质团集百需价花党华城石级整府离况亚请技际约示复病息究线似官火断精满支视消越器容照须九增研写称企八功吗包片史委乎查轻易早曾除农找装广显吧阿李标谈吃图念六引历首医局突专费号尽另周较注语仅考落青随选列武红响虽推势参希古众构房半节土投某案黑维革划敌致陈律足态护七兴派孩验责营星够章音跟志底站严巴例防族供效续施留讲型料终答紧黄绝奇察母京段依批群项故按河米围江织害斗双境客纪采举杀攻父苏密低朝友诉止细愿千值仍男钱破网热助倒育属坐帝限船脸职速刻乐否刚威毛状率甚独球般普怕弹校苦创假久错承印晚兰试股拿脑预谁益阳若哪微尼继送急血惊伤素药适波夜省初喜卫源食险待述陆习置居劳财环排福纳欢雷警获模充负云停木游龙树疑层冷洲冲射略范竟句室异激汉村哈策演简卡罪判担州静退既衣您宗积余痛检差富灵协角占配征修皮挥胜降阶审沉坚善妈刘读啊超免压银买皇养伊怀执副乱抗犯追帮宣佛岁航优怪香著田铁控税左右份穿艺背阵草脚概恶块顿敢守酒岛托央户烈洋哥索胡款靠评版宝座释景顾弟登货互付伯慢欧换闻危忙核暗姐介坏讨丽良序升监临亮露永呼味野架域沙掉括舰鱼杂误湾吉减编楚肯测败屋跑梦散温困剑渐封救贵枪缺楼县尚毫移娘朋画班智亦耳恩短掌恐遗固席松秘谢鲁遇康虑幸均销钟诗藏赶剧票损忽巨炮旧端探湖录叶春乡附吸予礼港雨呀板庭妇归睛饭额含顺输摇招婚脱补谓督毒油疗旅泽材灭逐莫笔亡鲜词圣择寻厂睡博勒烟授诺伦岸奥唐卖俄炸载洛健堂旁宫喝借君禁阴园谋宋避抓荣姑孙逃牙束跳顶玉镇雪午练迫爷篇肉嘴馆遍凡础洞卷坦牛宁纸诸训私庄祖丝翻暴森塔默握戏隐熟骨访弱蒙歌店鬼软典欲萨伙遭盘爸扩盖弄雄稳忘亿刺拥徒姆杨齐赛趣曲刀床迎冰虚玩析窗醒妻透购替塞努休虎扬途侵刑绿兄迅套贸毕唯谷轮库迹尤竞街促延震弃甲伟麻川申缓潜闪售灯针哲络抵朱埃抱鼓植纯夏忍页杰筑折郑贝尊吴秀混臣雅振染盛怒舞圆搞狂措姓残秋培迷诚宽宇猛摆梅毁伸摩盟末乃悲拍丁赵硬麦蒋操耶阻订彩抽赞魔纷沿喊违妹浪汇币丰蓝殊献桌啦瓦莱援译夺汽烧距裁偏符勇触课敬哭懂墙袭召罚侠厅拜巧侧韩冒债曼融惯享戴童犹乘挂奖绍厚纵障讯涉彻刊丈爆乌役描洗玛患妙镜唱烦签仙彼弗症仿倾牌陷鸟轰咱菜闭奋庆撤泪茶疾缘播朗杜奶季丹狗尾仪偷奔珠虫驻孔宜艾桥淡翼恨繁寒伴叹旦愈潮粮缩罢聚径恰挑袋灰捕徐珍幕映裂泰隔启尖忠累炎暂估泛荒偿横拒瑞忆孤鼻闹羊呆厉衡胞零穷舍码赫婆魂灾洪腿胆津俗辩胸晓劲贫仁偶辑邦恢赖圈摸仰润堆碰艇稍迟辆废净凶署壁御奉旋冬矿抬蛋晨伏吹鸡倍糊秦盾杯租骑乏隆诊奴摄丧污渡旗甘耐凭扎抢绪粗肩梁幻菲皆碎宙叔岩荡综爬荷悉蒂返井壮薄悄扫敏碍殖详迪矛霍允幅撒剩凯颗骂赏液番箱贴漫酸郎腰舒眉忧浮辛恋餐吓挺励辞艘键伍峰尺昨黎辈贯侦滑券崇扰宪绕趋慈乔阅汗枝拖墨胁插箭腊粉泥氏彭拔骗凤慧媒佩愤扑龄驱惜豪掩兼跃尸肃帕驶堡届欣惠册储飘桑闲惨洁踪勃宾频仇磨递邪撞拟滚奏巡颜剂绩贡疯坡瞧截燃焦殿伪柳锁逼颇昏劝呈搜勤戒驾漂饮曹朵仔柔俩孟腐幼践籍牧凉牲佳娜浓芳稿竹腹跌逻垂遵脉貌柏狱猜怜惑陶兽帐饰贷昌叙躺钢沟寄扶铺邓寿惧询汤盗肥尝匆辉奈扣廷澳嘛董迁凝慰厌脏腾幽怨鞋丢埋泉涌辖躲晋紫艰魏吾慌祝邮吐狠鉴曰械咬邻赤挤弯椅陪割揭韦悟聪雾锋梯猫祥阔誉筹丛牵鸣沈阁穆屈旨袖猎臂蛇贺柱抛鼠瑟戈牢逊迈欺吨琴衰瓶恼燕仲诱狼池疼卢仗冠粒遥吕玄尘冯抚浅敦纠钻晶岂峡苍喷耗凌敲菌赔涂粹扁亏寂煤熊恭湿循暖糖赋抑秩帽哀宿踏烂袁侯抖夹昆肝擦猪炼恒慎搬纽纹玻渔磁铜齿跨押怖漠疲叛遣兹祭醉拳弥斜档稀捷肤疫肿豆削岗晃吞宏癌肚隶履涨耀扭坛拨沃绘伐堪仆郭牺歼墓雇廉契拼惩捉覆刷劫嫌瓜歇雕闷乳串娃缴唤赢莲霸桃妥瘦搭赴岳嘉舱俊址庞耕锐缝悔邀玲惟斥宅添挖呵讼氧浩羽斤酷掠妖祸侍乙妨贪挣汪尿莉悬唇翰仓轨枚盐览傅帅庙芬屏寺胖璃愚滴疏萧姿颤丑劣柯寸扔盯辱匹俱辨饿蜂哦腔郁溃谨糟葛苗肠忌溜鸿爵鹏鹰笼丘桂滋聊挡纲肌茨壳痕碗穴膀卓贤卧膜毅锦欠哩函茫昂薛皱夸豫胃舌剥傲拾窝睁携陵哼棉晴铃填饲渴吻扮逆脆喘罩卜炉柴愉绳胎蓄眠竭喂傻慕浑昧滞卢痒馨朗舅兔蓉髓肩'
  };

  var toolbar = el('div');
  toolbar.style.cssText = 'display:flex;gap:6px;align-items:center;';
  var fontSel = document.createElement('select');
  fonts.forEach(function(f){ var o = document.createElement('option'); o.textContent = f; fontSel.appendChild(o); });
  var blockSel = document.createElement('select');
  Object.keys(blocks).forEach(function(k){ var o = document.createElement('option'); o.textContent = k; blockSel.appendChild(o); });
  toolbar.appendChild(el('span', '', '字体：')); toolbar.appendChild(fontSel);
  toolbar.appendChild(el('span', '', '字符集：')); toolbar.appendChild(blockSel);
  c.appendChild(toolbar);

  var grid = el('div', 'sunken');
  grid.style.cssText = 'flex:1;overflow:auto;background:#fff;padding:2px;display:flex;flex-wrap:wrap;align-content:flex-start;';
  c.appendChild(grid);

  var previewRow = el('div');
  previewRow.style.cssText = 'display:flex;gap:6px;align-items:center;';
  var prev = el('div', 'sunken');
  prev.style.cssText = 'width:56px;height:32px;background:#fff;display:flex;align-items:center;justify-content:center;font-size:20px;';
  var selText = document.createElement('input');
  selText.type = 'text'; selText.style.flex = '1';
  previewRow.appendChild(prev); previewRow.appendChild(selText);
  c.appendChild(previewRow);

  var chosen = '';
  function render(){
    grid.innerHTML = '';
    var chars = blocks[blockSel.value].split('');
    chars.forEach(function(ch){
      var cell = el('div', '', ch);
      cell.style.cssText = 'width:26px;height:26px;display:flex;align-items:center;justify-content:center;font-family:"' + fontSel.value + '";font-size:16px;cursor:pointer;';
      cell.addEventListener('mouseenter', function(){ prev.textContent = ch; });
      cell.addEventListener('click', function(){
        chosen += ch;
        selText.value = chosen;
        sndClick();
      });
      grid.appendChild(cell);
    });
  }
  fontSel.addEventListener('change', render);
  blockSel.addEventListener('change', render);
  render();

  var btnRow = el('div');
  btnRow.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;';
  btnRow.appendChild(button('复制', function(){
    window.__setClip('text', selText.value);
    sndDing();
  }, 70));
  btnRow.appendChild(button('清除', function(){ chosen = ''; selText.value = ''; }, 70));
  btnRow.appendChild(button('关闭', function(){ closeWindow(rec); }, 70));
  c.appendChild(btnRow);

  return rec;
}

/* ============================================================
   时钟 / 日历
   ============================================================ */
function openClock(){
  var tz = '本地时间';
  var showSec = true;
  var rec = createWindow({ title: '时钟', icon: 'time', w: 260, h: 330 });
  var c = el('div', 'content');
  c.style.alignItems = 'center';
  rec.body.appendChild(c);

  var face = el('div');
  face.style.cssText = 'width:190px;height:190px;border-radius:50%;background:#fff;border:2px solid #000;box-shadow:inset 0 0 0 6px #c0c0c0, 2px 2px 0 rgba(0,0,0,.3);position:relative;';
  c.appendChild(face);

  var ROOT = document.createElement('div');
  ROOT.setAttribute('style', 'position:absolute;inset:0;');
  for(var i = 0; i < 60; i++){
    var tick = document.createElement('div');
    var ang = i * 6 * Math.PI / 180;
    var r1 = i % 5 === 0 ? 78 : 84, r2 = 88;
    tick.style.cssText = 'position:absolute;left:50%;top:50%;width:1px;height:' + (r2 - r1) + 'px;background:' + (i % 5 === 0 ? '#000' : '#808080') + ';transform-origin:50% 0;transform:translate(-.5px,' + r1 + 'px) rotate(' + (i * 6) + 'deg);';
    ROOT.appendChild(tick);
  }
  ['12', '3', '6', '9'].forEach(function(t, i){
    var n = el('div', '', t);
    var ang = i * 90;
    n.style.cssText = 'position:absolute;left:50%;top:50%;font-weight:700;font-size:13px;transform:translate(-50%,-50%) rotate(' + ang + 'deg) translateY(-68px);';
    ROOT.appendChild(n);
  });
  face.appendChild(ROOT);

  function hand(w, h, color, cls){
    var d = document.createElement('div');
    d.className = cls;
    d.style.cssText = 'position:absolute;left:50%;top:50%;width:' + w + 'px;height:' + h + 'px;background:' + color + ';transform-origin:50% 100%;border-radius:1px;margin-left:' + (-w / 2) + 'px;margin-top:' + (-h) + 'px;';
    face.appendChild(d);
    return d;
  }
  var hHand = hand(4, 52, '#000');
  var mHand = hand(3, 74, '#000');
  var sHand = hand(1.5, 84, '#c00');

  var digital = el('div', '', '');
  digital.style.cssText = 'margin-top:10px;font-family:"宋体";font-size:14px;';
  c.appendChild(digital);
  var dateEl = el('div', '', '');
  dateEl.style.cssText = 'font-size:12px;color:#000080;';
  c.appendChild(dateEl);

  function tick(){
    var d = new Date();
    var off = 0;
    if(tz !== '本地时间') off = (DT_TZ[tz] || 0) - (-d.getTimezoneOffset() / 60);
    var hh = d.getHours() + off, mm = d.getMinutes(), ss = d.getSeconds(), ms = d.getMilliseconds();
    hh = ((hh % 24) + 24) % 24;
    hHand.style.transform = 'rotate(' + ((hh % 12) * 30 + mm * 0.5) + 'deg)';
    mHand.style.transform = 'rotate(' + (mm * 6 + ss * 0.1) + 'deg)';
    sHand.style.display = showSec ? 'block' : 'none';
    sHand.style.transform = 'rotate(' + (ss * 6) + 'deg)';
    digital.textContent = pad2(Math.floor(hh)) + ':' + pad2(mm) + (showSec ? ':' + pad2(ss) : '');
    var lunar = DT.solar2lunar(d.getFullYear(), d.getMonth() + 1, d.getDate());
    dateEl.textContent = d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + DT.weekName() + '　' + lunar.monthName + lunar.dayName;
  }
  var DT_TZ = { '北京时间': 8, '东京': 9, '伦敦': 0, '巴黎': 1, '莫斯科': 3, '纽约': -5, '洛杉矶': -8, '悉尼': 10 };
  tick();
  var iv = setInterval(tick, 100);
  rec.onClose = function(){ clearInterval(iv); };

  var ctl = el('div');
  ctl.style.cssText = 'display:flex;gap:6px;margin-top:8px;align-items:center;';
  var sel = document.createElement('select');
  ['本地时间'].concat(Object.keys(DT_TZ)).forEach(function(t){ var o = document.createElement('option'); o.textContent = t; sel.appendChild(o); });
  sel.addEventListener('change', function(){ tz = sel.value; });
  var chk = document.createElement('label');
  chk.style.cssText = 'display:flex;align-items:center;gap:3px;';
  var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = true;
  cb.addEventListener('change', function(){ showSec = cb.checked; });
  chk.appendChild(cb); chk.appendChild(document.createTextNode('秒针'));
  ctl.appendChild(sel); ctl.appendChild(chk);
  c.appendChild(ctl);

  attachMenuBar(rec, [
    { label: '查看', items: [
      { label: '模拟表盘', action: function(){ face.style.display = 'block'; } },
      { label: '数字显示', action: function(){ msgBox('时钟', digital.textContent, 'info'); } }
    ]},
    { label: '帮助', items: [{ label: '关于时钟', action: function(){ msgBox('关于时钟', 'Windows 98 时钟\r\n版本 4.10', 'info'); } }] }
  ]);
  return rec;
}

function openCalendar(){
  var rec = createWindow({ title: '日历', icon: 'time', w: 470, h: 420 });
  var c = el('div', 'content');
  rec.body.appendChild(c);
  var today = new Date();
  var y = today.getFullYear(), mo = today.getMonth() + 1;

  var head = el('div');
  head.style.cssText = 'display:flex;align-items:center;gap:8px;';
  var bPrevY = button('«', function(){ y--; draw(); }, 30);
  var bPrevM = button('‹', function(){ mo--; if(mo < 1){ mo = 12; y--; } draw(); }, 30);
  var title = el('div', '', '');
  title.style.cssText = 'flex:1;text-align:center;font-weight:700;font-size:14px;';
  var bNextM = button('›', function(){ mo++; if(mo > 12){ mo = 1; y++; } draw(); }, 30);
  var bNextY = button('»', function(){ y++; draw(); }, 30);
  head.appendChild(bPrevY); head.appendChild(bPrevM); head.appendChild(title); head.appendChild(bNextM); head.appendChild(bNextY);
  c.appendChild(head);

  var grid = el('div');
  grid.style.cssText = 'display:grid;grid-template-columns:repeat(7,1fr);gap:1px;background:#808080;border:1px solid #808080;';
  c.appendChild(grid);

  var info = el('div', 'statusbar');
  var s1 = el('div', 'sp', ''); s1.style.flex = '1';
  info.appendChild(s1);
  c.appendChild(info);

  function draw(){
    grid.innerHTML = '';
    title.textContent = y + ' 年 ' + mo + ' 月';
    ['日', '一', '二', '三', '四', '五', '六'].forEach(function(w){
      var h = el('div', '', w);
      h.style.cssText = 'background:#c0c0c0;text-align:center;padding:2px;font-weight:700;';
      if(w === '日' || w === '六') h.style.color = '#c00000';
      grid.appendChild(h);
    });
    var first = new Date(y, mo - 1, 1).getDay();
    var days = DT.daysInMonth(y, mo);
    for(var i = 0; i < first; i++){
      var blank = el('div');
      blank.style.cssText = 'background:#e8e8e8;min-height:44px;';
      grid.appendChild(blank);
    }
    for(var d = 1; d <= days; d++){
      var cell = el('div');
      cell.style.cssText = 'background:#fff;min-height:44px;padding:2px 3px;display:flex;flex-direction:column;gap:1px;cursor:default;';
      var isToday = (y === today.getFullYear() && mo === today.getMonth() + 1 && d === today.getDate());
      if(isToday) cell.style.background = '#ffffcc';
      var num = el('div', '', String(d));
      num.style.cssText = 'font-weight:700;' + (isToday ? 'color:#c00000;' : '');
      cell.appendChild(num);
      var lunar = DT.solar2lunar(y, mo, d);
      var lg = el('div', '', lunar.dayName === '初一' ? lunar.monthName : lunar.dayName);
      lg.style.cssText = 'font-size:10px;color:#606060;';
      cell.appendChild(lg);
      var jq = (function(){
        /* 节气近似日期（每月两个，误差 ±1 天） */
        var JQDAY = [[6, 20], [4, 19], [6, 21], [5, 20], [6, 21], [6, 21], [7, 23], [8, 23], [8, 23], [8, 23], [7, 22], [7, 22]];
        var pair = JQDAY[mo - 1];
        if(d === pair[0]) return Z.jq[(mo - 1) * 2];
        if(d === pair[1]) return Z.jq[(mo - 1) * 2 + 1];
        return '';
      })();
      if(jq){
        var j = el('div', '', jq);
        j.style.cssText = 'font-size:10px;color:#008000;';
        cell.appendChild(j);
      }
      cell.addEventListener('click', function(dd){
        return function(){
          s1.textContent = y + '年' + mo + '月' + dd + '日　' + DT.weekName(new Date(y, mo - 1, dd)) +
            '　农历' + DT.solar2lunar(y, mo, dd).monthName + DT.solar2lunar(y, mo, dd).dayName +
            '　' + DT.gzYear(y) + ' ' + DT.shengxiao(y) + '年';
        };
      }(d));
      cell.addEventListener('dblclick', function(dd){
        return function(){
          openNotepad('日历记事.TXT', '日期：' + y + '-' + pad2(mo) + '-' + pad2(dd) + '\r\n\r\n');
        };
      }(d));
      grid.appendChild(cell);
    }
  }
  draw();
  attachMenuBar(rec, [
    { label: '查看', items: [
      { label: '今天', action: function(){ var d = new Date(); y = d.getFullYear(); mo = d.getMonth() + 1; draw(); } },
      { label: '农历信息', action: function(){ var d = new Date(); msgBox('农历', DT.solar2lunar(d.getFullYear(), d.getMonth() + 1, d.getDate()).monthName + DT.solar2lunar(d.getFullYear(), d.getMonth() + 1, d.getDate()).dayName, 'info'); } }
    ]},
    { label: '帮助', items: [{ label: '关于日历', action: function(){ msgBox('关于日历', 'Windows 98 日历\r\n含农历与节气显示', 'info'); } }] }
  ]);
  return rec;
}
/* ============================================================
   第三版：资源管理器 / 回收站 / 查找 / 运行 / 显示属性 / 屏保 / 控制面板
   ============================================================ */

/* ---------- 资源管理器 ---------- */
function openExplorer(startPath){
  var path = startPath || '';
  var hist = [path], hpos = 0;
  var viewMode = 'large';
  var sortBy = 'name', sortAsc = true;
  var selName = null;
  var page = 0, PAGE = 240;

  var rec = createWindow({ title: (path ? path : '我的电脑') + ' - 资源管理器', icon: 'folderopen', w: 700, h: 470 });
  var c = el('div', 'content');
  c.style.cssText = 'padding:0;gap:0;';
  rec.body.appendChild(c);

  var bar = el('div', 'menubar');
  c.appendChild(bar);

  var toolbar = el('div');
  toolbar.style.cssText = 'display:flex;gap:2px;padding:2px;border-bottom:1px solid #808080;align-items:center;flex-wrap:wrap;';
  c.appendChild(toolbar);

  var addrRow = el('div');
  addrRow.style.cssText = 'display:flex;gap:3px;padding:2px;align-items:center;border-bottom:1px solid #808080;';
  addrRow.appendChild(el('span', '', '地址：'));
  var addr = document.createElement('input');
  addr.type = 'text';
  addr.style.flex = '1';
  addrRow.appendChild(addr);
  var goBtn = button('转到', function(){ navigate(addr.value); }, 54);
  addrRow.appendChild(goBtn);
  c.appendChild(addrRow);

  var main = el('div');
  main.style.cssText = 'flex:1;display:flex;min-height:0;';
  c.appendChild(main);

  var tree = el('div', 'sunken');
  tree.style.cssText = 'width:170px;overflow:auto;background:#fff;padding:2px;flex:0 0 auto;';
  main.appendChild(tree);

  var files = el('div');
  files.style.cssText = 'flex:1;overflow:auto;padding:4px;background:#fff;border:1px solid;border-color:#808080 #fff #fff #808080;';
  main.appendChild(files);

  var status = el('div', 'statusbar');
  var s1 = el('div', 'sp', ''); s1.style.flex = '1';
  var s2 = el('div', 'sp', ''); s2.style.width = '150px';
  status.appendChild(s1); status.appendChild(s2);
  c.appendChild(status);

  function mkBtn(label, fn, w){
    var b = button(label, fn, w || 52);
    b.style.height = '22px';
    b.style.minWidth = (w || 52) + 'px';
    toolbar.appendChild(b);
    return b;
  }

  mkBtn('后退', function(){ if(hpos > 0){ hpos--; path = hist[hpos]; render(); } else sndError(); });
  mkBtn('前进', function(){ if(hpos < hist.length - 1){ hpos++; path = hist[hpos]; render(); } else sndError(); });
  mkBtn('向上', function(){ var p = window.__fs.parentOf(path); if(!path) return; navigate(p); });
  toolbar.appendChild(el('div', '', '')).style.cssText = 'width:6px;';
  mkBtn('剪切', function(){ doCut(); });
  mkBtn('复制', function(){ doCopy(); });
  mkBtn('粘贴', function(){ doPaste(); });
  mkBtn('删除', function(){ doDelete(); });
  mkBtn('属性', function(){ doProps(); });
  mkBtn('刷新', function(){ render(); });
  var viewSel = document.createElement('select');
  [['大图标', 'large'], ['小图标', 'small'], ['列表', 'list'], ['详细资料', 'details']].forEach(function(v){
    var o = document.createElement('option'); o.value = v[1]; o.textContent = v[0]; viewSel.appendChild(o);
  });
  viewSel.style.marginLeft = '4px';
  viewSel.addEventListener('change', function(){ viewMode = viewSel.value; page = 0; render(); });
  toolbar.appendChild(viewSel);
  mkBtn('上一页', function(){ if(page > 0){ page--; renderFiles(); } }, 56).style.marginLeft = '4px';
  mkBtn('下一页', function(){ page++; renderFiles(); }, 56);

  function navigate(p){
    var n = window.__fs.resolve(p);
    if(!n){ sndError(); msgBox('资源管理器', '找不到 "' + p + '"，请检查路径是否正确。', 'warn'); return; }
    path = p;
    page = 0;
    hist = hist.slice(0, hpos + 1);
    hist.push(p);
    hpos = hist.length - 1;
    render();
  }

  function nodeChildren(){
    var n = window.__fs.resolve(path);
    if(!n) return [];
    return (n.children || []).slice().filter(function(c){ return !c.hidden || window.__showHidden; }).sort(function(a, b){
      if(a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      var r = 0;
      if(sortBy === 'name') r = a.name.localeCompare(b.name, 'zh');
      else if(sortBy === 'size') r = window.__fs.sizeOf(a) - window.__fs.sizeOf(b);
      else if(sortBy === 'type') r = String(fileIcon(a)).localeCompare(String(fileIcon(b)));
      return sortAsc ? r : -r;
    });
  }

  function renderTree(){
    tree.innerHTML = '';
    function addNode(node, p, depth){
      var row = el('div');
      row.style.cssText = 'padding:1px 2px;white-space:nowrap;display:flex;align-items:center;gap:3px;padding-left:' + (depth * 12 + 2) + 'px;';
      if(p === path){ row.style.background = '#000080'; row.style.color = '#fff'; }
      var icon = node.type === 'dir' ? (/(回收站)/.test(node.name) ? 'recycle' : (node.icon || 'folder')) : fileIcon(node);
      row.innerHTML = ICON(icon, 16) + '<span>' + esc(node.name) + '</span>';
      row.style.cursor = 'default';
      row.addEventListener('click', function(){ navigate(p); });
      tree.appendChild(row);
      if(node.children && depth < 4){
        node.children.forEach(function(ch){
          if(ch.type === 'dir' && (!ch.hidden || window.__showHidden)) addNode(ch, p ? p + '\\' + ch.name : ch.name, depth + 1);
        });
      }
    }
    FS_ROOT.children.forEach(function(ch){ addNode(ch, ch.name, 0); });
  }

  function renderFiles(){
    files.innerHTML = '';
    var allList = nodeChildren();
    var totalAll = allList.length;
    var pages = Math.max(1, Math.ceil(totalAll / PAGE));
    if(page >= pages) page = pages - 1;
    if(page < 0) page = 0;
    var list = allList.slice(page * PAGE, (page + 1) * PAGE);
    var node = window.__fs.resolve(path);
    if(viewMode === 'details'){
      var table = el('div');
      var head = el('div');
      head.style.cssText = 'display:flex;background:#c0c0c0;border-bottom:1px solid #808080;font-weight:700;';
      [['名称', 'flex:1'], ['大小', 'width:90px'], ['类型', 'width:90px'], ['修改日期', 'width:110px']].forEach(function(col, i){
        var h = el('div', '', col[0]);
        h.style.cssText = col[1] + ';padding:1px 4px;border-right:1px solid #808080;';
        h.addEventListener('click', function(){
          var keys = ['name', 'size', 'type', 'name'];
          if(sortBy === keys[i]) sortAsc = !sortAsc; else { sortBy = keys[i]; sortAsc = true; }
          renderFiles();
        });
        head.appendChild(h);
      });
      table.appendChild(head);
      list.forEach(function(ch){
        var row = el('div');
        row.style.cssText = 'display:flex;padding:1px 0;';
        if(ch.name === selName){ row.style.background = '#000080'; row.style.color = '#fff'; }
        var n1 = el('div'); n1.style.cssText = 'flex:1;padding:1px 4px;display:flex;align-items:center;gap:3px;overflow:hidden;';
        n1.innerHTML = ICON(fileIcon(ch), 16) + '<span>' + esc(window.__dispName ? window.__dispName(ch.name) : ch.name) + '</span>';
        var n2 = el('div', '', ch.type === 'dir' ? '' : window.__fs.sizeText(window.__fs.sizeOf(ch)));
        n2.style.cssText = 'width:90px;padding:1px 4px;';
        var n3 = el('div', '', ch.type === 'dir' ? '文件夹' : (ch.name.split('.').pop().toUpperCase() + ' 文件'));
        n3.style.cssText = 'width:90px;padding:1px 4px;';
        var n4 = el('div', '', new Date().toLocaleDateString('zh-CN'));
        n4.style.cssText = 'width:110px;padding:1px 4px;';
        row.appendChild(n1); row.appendChild(n2); row.appendChild(n3); row.appendChild(n4);
        bindItem(row, ch);
        table.appendChild(row);
      });
      files.appendChild(table);
    } else {
      var wrap = el('div');
      wrap.style.cssText = 'display:flex;flex-wrap:wrap;align-content:flex-start;gap:2px;' + (viewMode === 'list' ? 'flex-direction:column;' : '');
      list.forEach(function(ch){
        var item = el('div', 'efile');
        var size = 32;
        if(viewMode === 'small'){ size = 16; item.style.width = '150px'; item.style.display = 'flex'; item.style.alignItems = 'center'; item.style.gap = '4px'; item.style.textAlign = 'left'; }
        if(viewMode === 'list'){ size = 16; item.style.display = 'flex'; item.style.alignItems = 'center'; item.style.gap = '4px'; item.style.textAlign = 'left'; item.style.width = 'auto'; }
        item.innerHTML = ICON(fileIcon(ch), size) + '<div class="label" style="' + (viewMode !== 'large' ? 'margin:0;' : '') + '">' + esc(window.__dispName ? window.__dispName(ch.name) : ch.name) + '</div>';
        if(ch.name === selName) item.classList.add('sel');
        bindItem(item, ch);
        wrap.appendChild(item);
      });
      files.appendChild(wrap);
    }
    var total = totalAll;
    var bytes = allList.reduce(function(a, ch){ return a + window.__fs.sizeOf(ch); }, 0);
    s1.textContent = total + ' 个对象　' + window.__fs.sizeText(bytes) + (pages > 1 ? '　第 ' + (page + 1) + '/' + pages + ' 页' : '');
    s2.textContent = pages > 1 ? ('每页 ' + PAGE + ' 项') : '我的电脑';
    addr.value = path || '我的电脑';
    setWinTitle(rec, (path ? (path.replace(/\\+$/,'').split('\\').pop() || path.replace(/\\+$/,'')) : '我的电脑') + ' - 资源管理器');
  }

  function bindItem(node, ch){
    node.dataset.path = path ? path + '\\' + ch.name : ch.name;
    node.addEventListener('click', function(e){
      var all = files.querySelectorAll('.efile, div');
      if(!e.ctrlKey){
        var sels = files.querySelectorAll('.sel');
        for(var i = 0; i < sels.length; i++) sels[i].classList.remove('sel');
      }
      node.classList.add('sel');
      selName = ch.name;
    });
    node.addEventListener('dblclick', function(){ openFileNode(ch, path ? path + '\\' + ch.name : ch.name); });
    node.addEventListener('contextmenu', function(e){
      e.preventDefault();
      e.stopPropagation();
      selName = ch.name;
      showMenuAt(e.clientX, e.clientY, [
        { label: '打开', action: function(){ openFileNode(ch, path ? path + '\\' + ch.name : ch.name); } },
        { label: '打开方式…', action: function(){ v8OpenWith(ch.name, ch.content || '', path ? path + '\\' + ch.name : ch.name); } },
        { label: '复制路径', action: function(){ v9CopyPath(path ? path + '\\' + ch.name : ch.name); } },
        { sep: true },
        { label: '剪切', action: doCut },
        { label: '复制', action: doCopy },
        { sep: true },
        { label: '删除', action: doDelete },
        { label: '重命名', action: function(){ openRenameDlg(path + '\\' + ch.name); } },
        { sep: true },
        { label: '属性', action: function(){ openFileProps(path + '\\' + ch.name); } }
      ]);
    });
  }

  function targetName(){ return selName; }
  function doCut(){
    if(!targetName()){ sndError(); return; }
    window.__setClip('files', { path: path, names: [targetName()], cut: true });
    sndClick();
  }
  function doCopy(){
    if(!targetName()){ sndError(); return; }
    window.__setClip('files', { path: path, names: [targetName()], cut: false });
    sndClick();
  }
  function doPaste(){
    var cl = window.__getClip('files');
    if(!cl){ sndError(); return; }
    var n = 0;
    cl.names.forEach(function(nm){
      var src = cl.path ? cl.path + '\\' + nm : nm;
      if(cl.cut){
        if(window.__fs.moveTo(src, path)) n++;
      } else {
        if(window.__fs.copyTo(src, path)) n++;
      }
    });
    if(cl.cut) window.__setClip(null, null);
    s1.textContent = '已粘贴 ' + n + ' 个对象';
    render();
  }
  function doDelete(){
    if(!targetName()){ sndError(); return; }
    var nm = targetName();
    var full = path ? path + '\\' + nm : nm;
    if(window.__delFile){
      window.__delFile(full);
      selName = null;
      setTimeout(function(){ try { render(); } catch(e){} }, 150);
      return;
    }
    msgBox('确认删除', '确实要把 "' + nm + '" 放入回收站吗？', 'quest', function(ok){
      if(!ok) return;
      var node = window.__fs.removeChild(path, nm);
      if(node){
        window.__recycle.push(node, path);
        selName = null;
        render();
      }
    });
  }
  function doRename(){
    if(!targetName()){ sndError(); return; }
    var nm = targetName();
    askText('重命名', '新名称：', nm, function(v){
      if(!v || v === nm) return;
      var parent = window.__fs.resolve(path);
      if(!parent) return;
      for(var i = 0; i < parent.children.length; i++){
        if(parent.children[i].name === nm){
          parent.children[i].name = v;
          break;
        }
      }
      selName = v;
      render();
    });
  }
  function doProps(){
    if(!targetName()){ showFolderProps(); return; }
    var nm = targetName();
    var node = window.__fs.resolve(path ? path + '\\' + nm : nm);
    if(!node) return;
    var w = 340, h = 260, p = centerRect(w, h);
    var dlg = createWindow({ title: nm + ' 属性', icon: fileIcon(node), w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
    var dc = el('div', 'content');
    dlg.body.appendChild(dc);
    var info = el('div');
    info.style.cssText = 'display:flex;gap:10px;padding:6px;';
    info.innerHTML = ICON(fileIcon(node), 32);
    var txt = el('div');
    txt.innerHTML = '<div style="font-weight:700;">' + esc(node.name) + '</div>' +
      '<div>类型：' + (node.type === 'dir' ? '文件夹' : (node.name.split('.').pop().toUpperCase() + ' 文件')) + '</div>' +
      '<div>位置：' + esc(path || '我的电脑') + '</div>' +
      '<div>大小：' + window.__fs.sizeText(window.__fs.sizeOf(node)) + '</div>' +
      '<div>修改时间：' + new Date().toLocaleString('zh-CN') + '</div>';
    txt.style.cssText = 'display:flex;flex-direction:column;gap:2px;';
    info.appendChild(txt);
    dc.appendChild(info);
    var attr = el('div', '', '属性：');
    dc.appendChild(attr);
    var cbRow = el('div');
    cbRow.style.cssText = 'display:flex;gap:12px;padding-left:12px;';
    var ro = document.createElement('input'); ro.type = 'checkbox'; ro.checked = !!node.readonly;
    var hi = document.createElement('input'); hi.type = 'checkbox'; hi.checked = !!node.hidden;
    var l1 = el('label', '', ''); l1.style.cssText = 'display:flex;gap:3px;align-items:center;';
    l1.appendChild(ro); l1.appendChild(document.createTextNode('只读'));
    var l2 = el('label', '', ''); l2.style.cssText = 'display:flex;gap:3px;align-items:center;';
    l2.appendChild(hi); l2.appendChild(document.createTextNode('隐藏'));
    cbRow.appendChild(l1); cbRow.appendChild(l2);
    dc.appendChild(cbRow);
    var rr = el('div');
    rr.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;margin-top:auto;';
    rr.appendChild(button('确定', function(){ node.readonly = ro.checked; node.hidden = hi.checked; closeWindow(dlg); render(); }, 70));
    rr.appendChild(button('取消', function(){ closeWindow(dlg); }, 70));
    dc.appendChild(rr);
  }
  function showFolderProps(){
    msgBox('属性', '文件夹：' + (path || '我的电脑') + '\r\n对象数：' + nodeChildren().length + '\r\n占用空间：' + window.__fs.sizeText(window.__fs.sizeOf(window.__fs.resolve(path) || FS_ROOT)), 'info');
  }

  files.addEventListener('contextmenu', function(e){
    if(e.target.closest('.efile')) return;
    e.preventDefault();
    showMenuAt(e.clientX, e.clientY, [
      { label: '查看', items: [
        { label: '大图标', action: function(){ viewMode = 'large'; render(); } },
        { label: '小图标', action: function(){ viewMode = 'small'; render(); } },
        { label: '列表', action: function(){ viewMode = 'list'; render(); } },
        { label: '详细资料', action: function(){ viewMode = 'details'; render(); } },
        { sep: true },
        { label: '显示隐藏文件', action: function(){ window.__showHidden = !window.__showHidden; render(); } }
      ]},
      { label: '排列图标', items: [
        { label: '按名称', action: function(){ sortBy = 'name'; render(); } },
        { label: '按大小', action: function(){ sortBy = 'size'; render(); } },
        { label: '按类型', action: function(){ sortBy = 'type'; render(); } }
      ]},
      { sep: true },
      { label: '新建', items: (window.__newMenu ? window.__newMenu(path, function(name){
        selName = name;
        render();
      }) : [
        { label: '文件夹', action: newFolder },
        { label: '文本文档', action: newTextFile }
      ]) },
      { sep: true },
      { label: '粘贴', action: doPaste },
      { label: '刷新', action: render }
    ]);
  });

  function newFolder(){
    var node = window.__fs.resolve(path) || FS_ROOT;
    node.children = node.children || [];
    var name = '新建文件夹', k = 1;
    while(node.children.some(function(ch){ return ch.name === name; })){ name = '新建文件夹 (' + (++k) + ')'; }
    node.children.push(D(name, []));
    selName = name;
    render();
  }
  function newTextFile(){
    var node = window.__fs.resolve(path) || FS_ROOT;
    node.children = node.children || [];
    var name = '新建文本文档.TXT', k = 1;
    while(node.children.some(function(ch){ return ch.name === name; })){ name = '新建文本文档 (' + (++k) + ').TXT'; }
    node.children.push(F(name, '0 KB', ''));
    selName = name;
    render();
  }

  addr.addEventListener('keydown', function(e){ if(e.key === 'Enter') navigate(addr.value); });

  attachMenuBar(rec, [
    { label: '文件', items: [
      { label: '新建文件（其他类型）…', action: function(){ openNewFileWizard(path, function(name){ selName = name; render(); }); } },
      { label: '系统文件检查…', action: function(){ sfcScannow(); } },
      { sep: true },
      { label: '新建文件夹', action: newFolder },
      { label: '新建文本文档', action: newTextFile },
      { sep: true },
      { label: '关闭', action: function(){ closeWindow(rec); } }
    ]},
    { label: '编辑', items: [
      { label: '剪切', action: doCut },
      { label: '复制', action: doCopy },
      { label: '粘贴', action: doPaste },
      { label: '删除', action: doDelete },
      { label: '重命名', action: doRename }
    ]},
    { label: '查看', items: [
      { label: '大图标', action: function(){ viewMode = 'large'; render(); } },
      { label: '小图标', action: function(){ viewMode = 'small'; render(); } },
      { label: '列表', action: function(){ viewMode = 'list'; render(); } },
      { label: '详细资料', action: function(){ viewMode = 'details'; render(); } }
    ]},
    { label: '收藏', items: [{ label: '我的文档', action: function(){ navigate('C:\\我的文档'); } }] },
    { label: '帮助', items: [{ label: '关于 Windows', action: openAbout }] }
  ]);

  render = render || function(){};
  function render(){ renderTree(); renderFiles(); }
  render();
  return rec;
}

/* ---------- 回收站 ---------- */
function openRecycle(){
  var rec = createWindow({ title: '回收站', icon: 'recycle', w: 560, h: 380 });
  var c = el('div', 'content');
  c.style.cssText = 'padding:2px;gap:2px;';
  rec.body.appendChild(c);

  var bar = el('div', 'menubar');
  c.appendChild(bar);

  var toolbar = el('div');
  toolbar.style.cssText = 'display:flex;gap:3px;padding:2px;';
  c.appendChild(toolbar);

  var list = el('div');
  list.style.cssText = 'flex:1;overflow:auto;background:#fff;border:1px solid;border-color:#808080 #fff #fff #808080;padding:3px;';
  c.appendChild(list);

  var status = el('div', 'statusbar');
  var s1 = el('div', 'sp', ''); s1.style.flex = '1';
  status.appendChild(s1);
  c.appendChild(status);

  var sel = -1;

  function render(){
    list.innerHTML = '';
    var items = window.__recycle.list();
    if(!items.length){
      var empty = el('div');
      empty.style.cssText = 'display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;color:#808080;gap:6px;';
      empty.innerHTML = ICON('recycle', 48) + '<div>回收站是空的</div>';
      list.appendChild(empty);
      s1.textContent = '0 个对象';
      return;
    }
    items.forEach(function(it, i){
      var row = el('div');
      row.style.cssText = 'display:flex;align-items:center;gap:4px;padding:2px 4px;';
      if(i === sel){ row.style.background = '#000080'; row.style.color = '#fff'; }
      row.innerHTML = ICON(fileIcon(it.node), 16) +
        '<span style="flex:1;">' + esc(it.node.name) + '</span>' +
        '<span style="width:120px;">' + esc(it.from || '') + '</span>' +
        '<span style="width:130px;">' + new Date(it.time).toLocaleString('zh-CN') + '</span>' +
        '<span style="width:80px;">' + window.__fs.sizeText(it.size || 0) + '</span>';
      row.addEventListener('click', function(){ sel = i; render(); });
      row.addEventListener('dblclick', function(){ doRestore(); });
      row.addEventListener('contextmenu', function(e){
        e.preventDefault();
        sel = i;
        render();
        showMenuAt(e.clientX, e.clientY, [
          { label: '还原', action: doRestore },
          { label: '删除', action: doPurge },
          { sep: true },
          { label: '属性', action: function(){ msgBox('属性', it.node.name + '\r\n原位置：' + it.from + '\r\n删除时间：' + new Date(it.time).toLocaleString('zh-CN'), 'info'); } }
        ]);
      });
      list.appendChild(row);
    });
    s1.textContent = items.length + ' 个对象';
  }

  function doRestore(){
    if(sel < 0){ sndError(); return; }
    var it = window.__recycle.list()[sel];
    window.__recycle.restore(sel);
    sel = -1;
    render();
    sndDing();
    msgBox('回收站', '已将 "' + it.node.name + '" 还原到 ' + (it.from || '原位置') + '。', 'info');
  }
  function doPurge(){
    if(sel < 0){ sndError(); return; }
    window.__recycle.remove(sel);
    sel = -1;
    render();
  }

  function mkB(label, fn){ var b = button(label, fn, 60); b.style.height = '22px'; toolbar.appendChild(b); }
  mkB('还原', doRestore);
  mkB('删除', doPurge);
  mkB('清空', function(){
    if(!window.__recycle.list().length){ sndError(); return; }
    msgBox('确认删除', '确实要删除回收站中的 ' + window.__recycle.list().length + ' 个项目吗？', 'quest', function(ok){
      if(ok){ window.__recycle.clear(); sel = -1; render(); sndClick(); }
    });
  });

  attachMenuBar(rec, [
    { label: '文件', items: [
      { label: '还原', action: doRestore },
      { label: '清空回收站', action: function(){
          var n = window.__recycle.list().length;
          if(!n){ sndError(); return; }
          msgBox('确认删除', '确实要删除这 ' + n + ' 个项目吗？', 'quest', function(ok){
            if(ok){ window.__recycle.clear(); sel = -1; render(); sndClick(); }
          });
        } },
      { sep: true },
      { label: '关闭', action: function(){ closeWindow(rec); } }
    ]},
    { label: '编辑', items: [{ label: '全部选定', action: function(){ sel = 0; render(); } }] }
  ]);
  render();
  return rec;
}

/* ---------- 查找 ---------- */
function openFind(){
  var w = 490, h = 390, p = centerRect(w, h);
  var rec = createWindow({ title: '查找：所有文件', icon: 'find', w: w, h: h, x: p.x, y: p.y });
  var c = el('div', 'content');
  rec.body.appendChild(c);

  var row1 = el('div');
  row1.style.cssText = 'display:flex;gap:6px;align-items:center;';
  row1.appendChild(el('span', '', '名称：'));
  var qName = document.createElement('input'); qName.type = 'text'; qName.style.flex = '1'; qName.value = '*.*';
  row1.appendChild(qName);
  c.appendChild(row1);

  var row2 = el('div');
  row2.style.cssText = 'display:flex;gap:6px;align-items:center;';
  row2.appendChild(el('span', '', '包含文字：'));
  var qText = document.createElement('input'); qText.type = 'text'; qText.style.flex = '1';
  row2.appendChild(qText);
  c.appendChild(row2);

  var row3 = el('div');
  row3.style.cssText = 'display:flex;gap:6px;align-items:center;';
  row3.appendChild(el('span', '', '搜索范围：'));
  var scope = document.createElement('select');
  [['我的电脑', ''], ['C: 盘', 'C:'], ['我的文档', 'C:\\我的文档'], ['Windows', 'C:\\Windows'], ['D: 盘', 'D:']].forEach(function(s){
    var o = document.createElement('option'); o.value = s[1]; o.textContent = s[0]; scope.appendChild(o);
  });
  row3.appendChild(scope);
  var btn = button('开始查找', function(){ doFind(); }, 80);
  row3.appendChild(btn);
  c.appendChild(row3);

  var prog = el('div', 'prog');
  prog.innerHTML = '<i style="width:0%"></i>';
  prog.style.display = 'none';
  c.appendChild(prog);

  var results = el('div');
  results.style.cssText = 'flex:1;overflow:auto;background:#fff;border:1px solid;border-color:#808080 #fff #fff #808080;padding:3px;';
  c.appendChild(results);

  var status = el('div', 'statusbar');
  var s1 = el('div', 'sp', '准备就绪'); s1.style.flex = '1';
  status.appendChild(s1);
  c.appendChild(status);

  function matchName(name, pattern){
    var rx = '^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$';
    return new RegExp(rx, 'i').test(name);
  }

  function doFind(){
    results.innerHTML = '';
    var namePat = qName.value.trim() || '*.*';
    var textPat = qText.value.trim().toLowerCase();
    var root = window.__fs.resolve(scope.value) || FS_ROOT;
    var all = [];
    (function walk(node, p){
      (node.children || []).forEach(function(ch){
        var cp = p ? p + '\\' + ch.name : (scope.value || ch.name);
        if(ch.type === 'dir'){
          if(!/回收站/.test(ch.name)) walk(ch, cp);
        } else {
          if(!matchName(ch.name, namePat)) return;
          if(textPat && String(ch.content || '').toLowerCase().indexOf(textPat) < 0) return;
          all.push({ node: ch, path: cp });
        }
      });
    })(root, scope.value);

    prog.style.display = 'block';
    var shown = 0;
    var iv = setInterval(function(){
      prog.querySelector('i').style.width = Math.min(100, Math.round(shown / Math.max(1, all.length) * 100)) + '%';
      if(shown >= all.length){
        clearInterval(iv);
        prog.style.display = 'none';
        s1.textContent = '找到 ' + all.length + ' 个文件';
        return;
      }
      var it = all[shown++];
      var row = el('div');
      row.style.cssText = 'display:flex;gap:6px;align-items:center;padding:1px 3px;';
      row.innerHTML = ICON(fileIcon(it.node), 16) + '<span style="flex:1;">' + esc(it.node.name) + '</span>' +
        '<span style="width:180px;color:#606060;">' + esc(it.path) + '</span>' +
        '<span style="width:80px;">' + window.__fs.sizeText(window.__fs.sizeOf(it.node)) + '</span>';
      row.addEventListener('dblclick', function(){ openFileNode(it.node, it.path); });
      results.appendChild(row);
    }, 40);
  }

  attachMenuBar(rec, [
    { label: '文件', items: [
      { label: '开始查找', action: doFind },
      { label: '关闭', action: function(){ closeWindow(rec); } }
    ]},
    { label: '编辑', items: [{ label: '全选', action: function(){ msgBox('查找', '结果列表已全选。', 'info'); } }] }
  ]);
  return rec;
}

/* ---------- 运行 ---------- */
function openRun(prefill, direct){
  var w = 390, h = 178, p = centerRect(w, h);
  var rec = createWindow({ title: '运行', icon: 'run', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
  var c = el('div', 'content');
  rec.body.appendChild(c);

  var top = el('div');
  top.style.cssText = 'display:flex;gap:8px;align-items:flex-start;padding:4px;';
  top.innerHTML = ICON('run', 32);
  var txt = el('div', '', '请键入程序、文件夹、文档或 Internet 资源的名称，Windows 将为您打开它。');
  txt.style.cssText = 'flex:1;line-height:16px;';
  top.appendChild(txt);
  c.appendChild(top);

  var row = el('div');
  row.style.cssText = 'display:flex;gap:6px;align-items:center;';
  row.appendChild(el('span', '', '打开：'));
  var inp = document.createElement('input');
  inp.type = 'text';
  inp.style.flex = '1';
  inp.value = prefill || '';
  row.appendChild(inp);
  c.appendChild(row);

  var btns = el('div');
  btns.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;padding-top:8px;';
  btns.appendChild(button('确定', function(){ var v = inp.value; closeWindow(rec); exec(v); }, 70));
  btns.appendChild(button('取消', function(){ closeWindow(rec); }, 70));
  btns.appendChild(button('浏览...', function(){ openExplorer('C:\\我的文档'); }, 70));
  c.appendChild(btns);

  function exec(cmd){
    var s = String(cmd || '').trim();
    if(!s){ sndError(); return; }
    var low = s.toLowerCase().replace(/^.*[\\/]/, '').replace(/\.(exe|com|bat)$/, '');
    var MAP = {
      'notepad': function(){ openNotepad(); },
      '记事本': function(){ openNotepad(); },
      'calc': function(){ openCalc(); },
      '计算器': function(){ openCalc(); },
      'pbrush': function(){ openPaint(); },
      'mspaint': function(){ openPaint(); },
      '画图': function(){ openPaint(); },
      'winmine': function(){ openMinesweeper(); },
      '扫雷': function(){ openMinesweeper(); },
      'sol': function(){ openSolitaire(); },
      '纸牌': function(){ openSolitaire(); },
      'freecell': function(){ openFreeCell(); },
      '空当接龙': function(){ openFreeCell(); },
      'explorer': function(){ openExplorer(''); },
      '资源管理器': function(){ openExplorer(''); },
      'control': function(){ openControlPanel(); },
      '控制面板': function(){ openControlPanel(); },
      'regedit': function(){ openRegedit(); },
      '注册表编辑器': function(){ openRegedit(); },
      'msinfo32': function(){ openSysInfo(); },
      '系统信息': function(){ openSysInfo(); },
      'taskman': function(){ openTaskMan(); },
      'taskmgr': function(){ openTaskMan(); },
      'charmap': function(){ openCharMap(); },
      '字符映射表': function(){ openCharMap(); },
      'clock': function(){ openClock(); },
      '时钟': function(){ openClock(); },
      'cal': function(){ openCalendar(); },
      '日历': function(){ openCalendar(); },
      'command': function(){ openDOS(); },
      'cmd': function(){ openDOS(); },
      'dos': function(){ openDOS(); },
      'iexplore': function(){ openIE(); },
      'ie': function(){ openIE(); },
      'winver': function(){ openAbout(); },
      'about': function(){ openAbout(); },
      'welcome': function(){ openWelcome(); },
      'media': function(){ openMedia(); },
      'mplayer': function(){ openMedia(); },
      'units': function(){ openUnits(); },
      'api': function(){ openApiBrowser(); },
      'elements': function(){ openElements(); },
      'scandsk': function(){ runScanDisk(); },
      'defrag': function(){ runDefrag(); },
      'winhelp': function(){ openHelp(); }
    };
    if(MAP[low]){ MAP[low](); return; }
    var node = window.__fs.resolve(s) || window.__fs.resolve('C:\\' + s) || window.__fs.resolve('C:\\Windows\\' + s);
    if(node){ openFileNode(node, s); return; }
    sndError();
    msgBox('运行', '找不到文件 "' + s + '"（或它的组件之一）。请确定路径和文件名是否正确，而且所需的库文件均可用。', 'error');
  }

  setTimeout(function(){ inp.focus(); }, 40);
  inp.addEventListener('keydown', function(e){
    if(e.key === 'Enter'){ var v = inp.value; closeWindow(rec); exec(v); }
  });
  if(direct && prefill) setTimeout(function(){ closeWindow(rec); exec(prefill); }, 10);
  return rec;
}



try{ window.__ui=window.__ui||{}; window.__ui.explorerAt=openExplorer; }catch(e){}

/* ============================================================
   第三版：空当接龙 / 媒体播放器 / 注册表 / 系统信息 / 任务管理器
             / 单位换算 / 函数库浏览器 / 元素周期表
   ============================================================ */

/* ---------- 空当接龙（完整规则：7 列、4 个自由单元、4 个接牌位） ---------- */
function openFreeCell(){
  var rec = createWindow({ title: '空当接龙', icon: 'cards', w: 660, h: 480 });
  var c = el('div', 'content');
  c.style.cssText = 'padding:2px;';
  rec.body.appendChild(c);

  var cols = [[], [], [], [], [], [], [], []];
  var free = [null, null, null, null];
  var found = [[], [], [], []];
  var hist = [];
  var selCard = null;
  var SUITS = ['♠', '♥', '♦', '♣'];
  var RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

  function isRed(cd){ return cd.s === 1 || cd.s === 2; }

  function deal(){
    cols = [[], [], [], [], [], [], [], []];
    free = [null, null, null, null];
    found = [[], [], [], []];
    hist = [];
    var deck = [];
    for(var s = 0; s < 4; s++) for(var r = 1; r <= 13; r++) deck.push({ s: s, r: r, up: true });
    for(var i = deck.length - 1; i > 0; i--){ var j = Math.floor(Math.random() * (i + 1)); var t = deck[i]; deck[i] = deck[j]; deck[j] = t; }
    for(var k = 0; k < 52; k++) cols[k % 8].push(deck[k]);
    render();
  }

  function snap(){
    hist.push(JSON.stringify({ cols: cols, free: free, found: found }));
    if(hist.length > 60) hist.shift();
  }
  function undo(){
    if(!hist.length){ sndError(); return; }
    var s = JSON.parse(hist.pop());
    cols = s.cols; free = s.free; found = s.found;
    selCard = null;
    render();
  }

  function canStack(cd, dest){
    if(!dest.length) return true;
    var top = dest[dest.length - 1];
    return isRed(cd) !== isRed(top) && cd.r === top.r - 1;
  }

  function autoCollect(){
    var moved = false;
    for(var i = 0; i < 8; i++){
      var pile = cols[i];
      if(!pile.length) continue;
      var cd = pile[pile.length - 1];
      for(var f = 0; f < 4; f++){
        var need = found[f].length + 1;
        var suitOk = true;
        if(found[f].length && found[f][0].s !== cd.s) suitOk = false;
        if(cd.r === need && suitOk){
          snap();
          pile.pop();
          found[f].push(cd);
          moved = true;
          break;
        }
      }
    }
    return moved;
  }

  function win(){
    return found.every(function(f){ return f.length === 13; });
  }

  function render(){
    c.innerHTML = '';
    var top = el('div');
    top.style.cssText = 'display:flex;gap:6px;padding:4px;margin-bottom:4px;';
    /* 自由单元 */
    for(var f = 0; f < 4; f++){
      (function(idx){
        var slot = el('div');
        slot.style.cssText = 'width:52px;height:70px;border:1px solid #808080;background:#008000;position:relative;display:flex;align-items:center;justify-content:center;';
        if(free[idx]){
          var cd = free[idx];
          var card = cardNode(cd, false);
          card.style.position = 'absolute';
          card.onclick = function(){ selCard = { card: cd, from: 'free', idx: idx }; render(); };
          slot.appendChild(card);
        }
        top.appendChild(slot);
      })(f);
    }
    top.appendChild(el('div', '')).style.cssText = 'flex:1;';
    /* 接牌位 */
    for(var ff = 0; ff < 4; ff++){
      (function(idx){
        var slot = el('div');
        slot.style.cssText = 'width:52px;height:70px;border:1px solid #808080;background:#008000;position:relative;';
        var pile = found[idx];
        if(pile.length){
          var card = cardNode(pile[pile.length - 1], true);
          card.style.position = 'absolute';
          slot.appendChild(card);
        } else {
          slot.innerHTML = '<div style="color:#cfcfcf;font-size:20px;text-align:center;line-height:70px;">' + SUITS[idx] + '</div>';
        }
        top.appendChild(slot);
      })(ff);
    }
    c.appendChild(top);

    var board = el('div');
    board.style.cssText = 'display:flex;gap:6px;padding:4px;flex:1;background:#008000;';
    cols.forEach(function(pile, ci){
      var col = el('div');
      col.style.cssText = 'width:52px;position:relative;min-height:300px;';
      if(!pile.length){
        col.innerHTML = '<div style="width:52px;height:70px;border:1px solid #808080;"></div>';
        col.onclick = function(){
          if(selCard && selCard.from === 'col'){
            snap();
            var p = cols[selCard.idx]; var mv = p.splice(selCard.card.pos);
            cols[ci] = cols[ci].concat(mv);
            selCard = null;
            if(!autoCollect()) {} else {}
            render();
          }
        };
      }
      pile.forEach(function(cd, i){
        var card = cardNode(cd, i > 0);
        card.style.position = 'absolute';
        card.style.top = (i * 18) + 'px';
        card.onclick = function(e){
          e.stopPropagation();
          if(selCard && selCard.from === 'col' && selCard.idx !== ci){
            snap();
            var p = cols[selCard.idx];
            var mv = p.splice(selCard.card.pos);
            if(canStack(mv[0], pile)){ cols[ci] = pile.concat(mv); }
            else { cols[selCard.idx] = mv.concat(p); sndError(); }
            selCard = null;
            autoCollect();
            render();
            return;
          }
          if(selCard && selCard.from === 'free'){
            snap();
            if(canStack(selCard.card, pile)){
              free[selCard.idx] = null;
              cols[ci] = pile.concat([selCard.card]);
              autoCollect();
            }
            selCard = null;
            render();
            return;
          }
          if(selCard && selCard.card === cd){ selCard = null; render(); return; }
          selCard = { card: cd, from: 'col', idx: ci, pos: i };
          render();
        };
        col.appendChild(card);
      });
      col.onclick = function(){
        if(selCard && selCard.from === 'col' && selCard.idx !== ci){
          snap();
          var p = cols[selCard.idx];
          var mv = p.splice(selCard.card.pos);
          if(canStack(mv[0], pile)){ cols[ci] = pile.concat(mv); autoCollect(); }
          else { cols[selCard.idx] = mv.concat(p); sndError(); }
          selCard = null;
          render();
        } else if(selCard && selCard.from === 'free'){
          snap();
          if(canStack(selCard.card, pile)){ free[selCard.idx] = null; cols[ci] = pile.concat([selCard.card]); autoCollect(); }
          selCard = null;
          render();
        }
      };
      board.appendChild(col);
    });
    c.appendChild(board);

    var bar = el('div');
    bar.style.cssText = 'display:flex;gap:6px;padding:4px;';
    bar.appendChild(button('新游戏', function(){ deal(); }, 70));
    bar.appendChild(button('撤销', undo, 70));
    bar.appendChild(button('移动到空单元', function(){
      if(!selCard || selCard.from !== 'col'){ sndError(); return; }
      for(var i = 0; i < 4; i++){
        if(!free[i]){
          snap();
          var p = cols[selCard.idx];
          var mv = p.splice(selCard.card.pos);
          free[i] = mv[0];
          if(mv.length > 1) cols[selCard.idx] = p.concat(mv.slice(1));
          selCard = null;
          render();
          return;
        }
      }
      sndError();
      msgBox('空当接龙', '自由单元已满。', 'info');
    }, 110));
    bar.appendChild(button('自动收牌', function(){ if(autoCollect()) render(); else sndError(); }, 80));
    c.appendChild(bar);

    if(win()){
      sndDing();
      setTimeout(function(){ msgBox('空当接龙', '恭喜！你赢了这一局。', 'info'); }, 200);
    }
  }

  function cardNode(cd, small){
    var d = el('div');
    var red = isRed(cd);
    d.style.cssText = 'width:50px;height:68px;background:#fff;border:1px solid #000;border-radius:3px;font-family:"Times New Roman",serif;color:' + (red ? '#c00000' : '#000') + ';box-shadow:1px 1px 0 rgba(0,0,0,.4);display:flex;flex-direction:column;padding:1px 3px;box-sizing:border-box;' + (small ? 'height:20px;overflow:hidden;' : '');
    d.innerHTML = '<div style="font-size:12px;font-weight:700;line-height:13px;">' + RANKS[cd.r] + SUITS[cd.s] + '</div>' +
      (small || cd.r === null ? '' : '<div style="flex:1;display:flex;align-items:center;justify-content:center;font-size:22px;">' + SUITS[cd.s] + '</div>');
    return d;
  }

  attachMenuBar(rec, [
    { label: '游戏', items: [
      { label: '新游戏', action: deal },
      { label: '撤销', action: undo },
      { sep: true },
      { label: '退出', action: function(){ closeWindow(rec); } }
    ]},
    { label: '帮助', items: [{ label: '玩法说明', action: function(){
      msgBox('空当接龙', '把同花色牌从 A 到 K 依次移到右上角的接牌位。\r\n列中牌须红黑交替、点数递减。\r\n左上角 4 个自由单元各可暂存一张牌。', 'info');
    } }] }
  ]);
  deal();
  return rec;
}

/* ---------- 媒体播放器（Web Audio 合成演奏） ---------- */
function openMedia(filePath){
  var rec = createWindow({ title: '媒体播放器', icon: 'media', w: 460, h: 300 });
  var c = el('div', 'content');
  rec.body.appendChild(c);

  var screen = el('div');
  screen.style.cssText = 'height:110px;background:#000;color:#0f0;font-family:monospace;font-size:11px;padding:4px;overflow:hidden;position:relative;';
  var viz = document.createElement('canvas');
  viz.width = 430; viz.height = 100;
  viz.style.cssText = 'width:100%;height:100%;display:block;';
  screen.appendChild(viz);
  c.appendChild(screen);

  var tracks = [
    { name: '小星星.mid', notes: [[261.63,1],[261.63,1],[392.00,1],[392.00,1],[440.00,1],[440.00,1],[392.00,2],[349.23,1],[349.23,1],[329.63,1],[329.63,1],[293.66,1],[293.66,1],[261.63,2]] },
    { name: '欢乐颂.mid', notes: [[329.63,1],[329.63,1],[349.23,1],[392.00,1],[392.00,1],[349.23,1],[329.63,1],[293.66,1],[261.63,1],[261.63,1],[293.66,1],[329.63,1],[329.63,1.5],[293.66,0.5],[293.66,2]] },
    { name: '卡农片段.mid', notes: [[587.33,1],[440.00,1],[493.88,1],[369.99,1],[415.30,1],[293.66,1],[329.63,1],[246.94,1]] },
    { name: '致爱丽丝.mid', notes: [[659.25,0.5],[622.25,0.5],[659.25,0.5],[622.25,0.5],[659.25,0.5],[493.88,0.5],[587.33,0.5],[523.25,0.5],[440.00,1]] }
  ];
  var cur = 0, playing = false, timer = null, pos = 0;

  var info = el('div', '', '就绪');
  info.style.cssText = 'padding:2px;font-size:12px;';
  c.appendChild(info);

  var prog = el('div', 'prog');
  prog.innerHTML = '<i style="width:0%"></i>';
  c.appendChild(prog);

  var ctl = el('div');
  ctl.style.cssText = 'display:flex;gap:4px;align-items:center;padding-top:4px;';
  var trackSel = document.createElement('select');
  tracks.forEach(function(t, i){ var o = document.createElement('option'); o.value = i; o.textContent = t.name; trackSel.appendChild(o); });
  ctl.appendChild(trackSel);
  c.appendChild(ctl);

  var btns = el('div');
  btns.style.cssText = 'display:flex;gap:4px;padding-top:4px;';
  var bPlay = button('播放', function(){ toggle(); }, 60);
  var bStop = button('停止', function(){ stop(); }, 60);
  btns.appendChild(bPlay); btns.appendChild(bStop);
  btns.appendChild(button('上一曲', function(){ cur = (cur - 1 + tracks.length) % tracks.length; trackSel.value = cur; if(playing) { stop(); play(); } }, 60));
  btns.appendChild(button('下一曲', function(){ cur = (cur + 1) % tracks.length; trackSel.value = cur; if(playing) { stop(); play(); } }, 60));
  c.appendChild(btns);

  var volRow = el('div');
  volRow.style.cssText = 'display:flex;gap:6px;align-items:center;padding-top:4px;';
  volRow.appendChild(el('span', '', '音量：'));
  var vol = document.createElement('input');
  vol.type = 'range'; vol.min = '0'; vol.max = '100'; vol.value = String(Math.round((window.__settings.get('volume') || 0.8) * 100));
  volRow.appendChild(vol);
  c.appendChild(volRow);

  var ctx2 = null, gain = null, analyser = null, raf = null;
  function ensureAudio(){
    var Ctor = window.AudioContext || window.webkitAudioContext;
    if(!Ctor) return null;
    if(!ctx2){ ctx2 = new Ctor(); gain = ctx2.createGain(); analyser = ctx2.createAnalyser(); analyser.fftSize = 64; gain.connect(analyser); analyser.connect(ctx2.destination); }
    if(ctx2.state === 'suspended') ctx2.resume();
    return ctx2;
  }

  function draw(){
    var g2 = viz.getContext('2d');
    g2.fillStyle = '#000'; g2.fillRect(0, 0, viz.width, viz.height);
    g2.strokeStyle = '#0f0';
    if(analyser){
      var data = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(data);
      for(var i = 0; i < data.length; i++){
        var h = data[i] / 255 * viz.height;
        g2.fillStyle = 'rgba(0,255,0,' + (0.35 + data[i] / 400) + ')';
        g2.fillRect(i * (viz.width / data.length), viz.height - h, viz.width / data.length - 1, h);
      }
    }
    raf = requestAnimationFrame(draw);
  }
  draw();

  function play(){
    var ctxA = ensureAudio();
    if(!ctxA) return;
    playing = true;
    bPlay.textContent = '暂停';
    var t = tracks[cur];
    var t0 = ctxA.currentTime + 0.05, acc = 0;
    var total = t.notes.reduce(function(a, n){ return a + n[1]; }, 0);
    t.notes.forEach(function(n){
      var o = ctxA.createOscillator(), g2 = ctxA.createGain();
      o.type = 'triangle';
      o.frequency.value = n[0];
      var dur = n[1] * 0.42;
      g2.gain.setValueAtTime(0.0001, t0 + acc);
      g2.gain.linearRampToValueAtTime(0.10 * (window.__settings.get('volume') || 0.8), t0 + acc + 0.02);
      g2.gain.exponentialRampToValueAtTime(0.0001, t0 + acc + dur);
      o.connect(g2); g2.connect(gain);
      o.start(t0 + acc); o.stop(t0 + acc + dur + 0.02);
      acc += n[1] * 0.42;
    });
    info.textContent = '正在播放：' + t.name;
    var start = Date.now(), dur2 = total * 0.42 * 1000;
    clearInterval(timer);
    timer = setInterval(function(){
      var pc = Math.min(100, (Date.now() - start) / dur2 * 100);
      prog.querySelector('i').style.width = pc + '%';
      if(pc >= 100){ stop(); cur = (cur + 1) % tracks.length; trackSel.value = cur; }
    }, 60);
  }
  function stop(){
    playing = false;
    bPlay.textContent = '播放';
    clearInterval(timer);
    prog.querySelector('i').style.width = '0%';
    info.textContent = '已停止';
    if(ctx2){ try { ctx2.close(); } catch(e){} ctx2 = null; gain = null; analyser = null; }
  }
  function toggle(){ if(playing) stop(); else play(); }

  trackSel.addEventListener('change', function(){ cur = parseInt(trackSel.value, 10) || 0; if(playing){ stop(); play(); } else info.textContent = '已选择：' + tracks[cur].name; });
  vol.addEventListener('input', function(){
    window.__settings.set('volume', parseInt(vol.value, 10) / 100);
    window.__snd.level = parseInt(vol.value, 10) / 100;
  });

  attachMenuBar(rec, [
    { label: '文件', items: [
      { label: '打开...', action: function(){ openExplorer('C:\\我的文档'); } },
      { sep: true },
      { label: '退出', action: function(){ stop(); closeWindow(rec); } }
    ]},
    { label: '播放', items: [
      { label: '播放/暂停', action: toggle },
      { label: '停止', action: stop },
      { label: '下一曲', action: function(){ cur = (cur + 1) % tracks.length; if(playing){ stop(); play(); } } }
    ]},
    { label: '帮助', items: [{ label: '关于', action: function(){ msgBox('媒体播放器', 'Windows Media Player 6.0 模拟版\r\n音频由 Web Audio 实时合成。', 'info'); } }] }
  ]);

  rec.onClose = function(){ stop(); if(raf) cancelAnimationFrame(raf); };
  return rec;
}

/* ---------- 注册表编辑器 ---------- */
function openRegedit(){
  var rec = createWindow({ title: '注册表编辑器', icon: 'regedit', w: 620, h: 420 });
  var c = el('div', 'content');
  c.style.cssText = 'padding:2px;gap:2px;';
  rec.body.appendChild(c);

  var bar = el('div', 'menubar');
  c.appendChild(bar);

  var main = el('div');
  main.style.cssText = 'flex:1;display:flex;gap:2px;min-height:0;';
  c.appendChild(main);

  var left = el('div', 'sunken');
  left.style.cssText = 'width:220px;overflow:auto;background:#fff;padding:2px;';
  main.appendChild(left);

  var right = el('div', 'sunken');
  right.style.cssText = 'flex:1;overflow:auto;background:#fff;padding:2px;';
  main.appendChild(right);

  var status = el('div', 'statusbar');
  var s1 = el('div', 'sp', ''); s1.style.flex = '1';
  status.appendChild(s1);
  c.appendChild(status);

  var data = window.__settings.all();
  var keys = Object.keys(window.__settings.def);

  function renderLeft(){
    left.innerHTML = '';
    var root = el('div', '', '▣ 我的电脑');
    root.style.cssText = 'padding:1px 2px;font-weight:700;';
    left.appendChild(root);
    var hk = el('div', '', '  ▤ HKEY_CURRENT_USER');
    hk.style.padding = '1px 2px';
    left.appendChild(hk);
    var sw = el('div', '', '    ▤ Software');
    sw.style.padding = '1px 2px';
    left.appendChild(sw);
    var ms = el('div', '', '      ▤ Microsoft');
    ms.style.padding = '1px 2px';
    left.appendChild(ms);
    var w98 = el('div', '', '        ▤ Windows98');
    w98.style.cssText = 'padding:1px 2px;background:#000080;color:#fff;';
    left.appendChild(w98);
    var cur = el('div', '', '          ▤ CurrentVersion');
    cur.style.padding = '1px 4px 1px 2px';
    left.appendChild(cur);
    keys.forEach(function(k){
      var row = el('div', '', '            ' + k);
      row.style.padding = '1px 2px';
      row.addEventListener('click', function(){ showValue(k); });
      left.appendChild(row);
    });
  }

  function showValue(k){
    right.innerHTML = '';
    var head = el('div');
    head.style.cssText = 'display:flex;background:#c0c0c0;font-weight:700;border-bottom:1px solid #808080;';
    [['名称', 'flex:1'], ['类型', 'width:120px'], ['数据', 'flex:2']].forEach(function(t){
      var h = el('div', '', t[0]);
      h.style.cssText = t[1] + ';padding:1px 4px;border-right:1px solid #808080;';
      head.appendChild(h);
    });
    right.appendChild(head);
    var row = el('div');
    row.style.cssText = 'display:flex;padding:1px 0;';
    var v = data[k];
    var type = typeof v === 'boolean' ? 'REG_DWORD' : (typeof v === 'number' ? 'REG_DWORD' : 'REG_SZ');
    var n1 = el('div', '', '(默认)'); n1.style.cssText = 'flex:1;padding:1px 4px;';
    var n2 = el('div', '', type); n2.style.cssText = 'width:120px;padding:1px 4px;';
    var n3 = el('div', '', String(v)); n3.style.cssText = 'flex:2;padding:1px 4px;';
    row.appendChild(n1); row.appendChild(n2); row.appendChild(n3);
    row.addEventListener('dblclick', function(){
      askText('编辑字符串', k + ' 的值：', String(v), function(nv){
        var out = nv;
        if(type === 'REG_DWORD') out = nv === 'true' ? true : (nv === 'false' ? false : Number(nv));
        window.__settings.set(k, out);
        data = window.__settings.all();
        showValue(k);
      });
    });
    right.appendChild(row);
    s1.textContent = 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows98\\CurrentVersion\\' + k;
  }

  attachMenuBar(rec, [
    { label: '文件', items: [
      { label: '导出...', action: function(){ msgBox('导出', '已导出注册表配置（JSON 格式）：\r\n\r\n' + JSON.stringify(window.__settings.all()).slice(0, 300) + '...', 'info'); } },
      { label: '关闭', action: function(){ closeWindow(rec); } }
    ]},
    { label: '编辑', items: [
      { label: '刷新', action: function(){ data = window.__settings.all(); renderLeft(); } }
    ]}
  ]);
  renderLeft();
  return rec;
}

/* ---------- 系统信息 ---------- */
function openSysInfo(){
  var rec = createWindow({ title: '系统信息', icon: 'sysinfo', w: 520, h: 420 });
  var c = el('div', 'content');
  c.style.cssText = 'padding:2px;gap:2px;';
  rec.body.appendChild(c);
  var bar = el('div', 'menubar');
  c.appendChild(bar);

  var tree = el('div', 'sunken');
  tree.style.cssText = 'flex:1;overflow:auto;background:#fff;padding:6px;font-family:"宋体";font-size:12px;white-space:pre-wrap;line-height:18px;';
  c.appendChild(tree);

  function collect(){
    var mem = '';
    try { mem = performance.memory ? (performance.memory.usedJSHeapSize / 1048576).toFixed(1) + ' MB / ' + (performance.memory.jsHeapSizeLimit / 1048576).toFixed(0) + ' MB' : '（浏览器未公开）'; } catch(e){ mem = '（不可用）'; }
    var a = SYS.ua();
    var browser = /Edg\//.test(a) ? 'Microsoft Edge' : (/Chrome\//.test(a) ? 'Google Chrome' : (/Firefox\//.test(a) ? 'Mozilla Firefox' : '未知'));
    var ver = (a.match(/(Edg|Chrome|Firefox)\/([\d.]+)/) || [])[2] || '未知';
    return [
      '系统信息',
      '────────────────────────────',
      '操作系统名称：Microsoft Windows 98',
      '版本：4.10.1998',
      '系统制造商：Microsoft Corporation',
      '注册所有者：Administrator',
      '',
      '计算机',
      '────────────────────────────',
      '处理器：' + (navigator.hardwareConcurrency || 1) + ' 个逻辑处理器',
      '物理内存：' + (navigator.deviceMemory ? navigator.deviceMemory + ' GB' : '未公开'),
      '可用堆内存：' + mem,
      '屏幕：' + screen.width + ' × ' + screen.height + '，' + screen.colorDepth + ' 位色',
      '视口：' + window.innerWidth + ' × ' + window.innerHeight,
      '设备像素比：' + (window.devicePixelRatio || 1),
      '语言：' + (navigator.language || 'zh-CN'),
      '时区偏移：UTC' + (SYS.tzOffset() >= 0 ? '+' : '') + SYS.tzOffset(),
      '',
      '运行环境（浏览器提供）',
      '────────────────────────────',
      '浏览器：' + browser + ' ' + ver,
      '音频引擎：' + SYS.sampleRate(),
      '存储已用：' + SYS.storage() + ' 字符',
      '存储键：' + SYS.storageKeys().join(', '),
      '本会话已运行：' + SYS.uptime(window.__bootTime || Date.now()) + ' 秒',
      '',
      'Windows 98 模拟层',
      '────────────────────────────',
      '内置函数库：' + (window.API98 ? API98.total : 0) + ' 个可调用函数',
      '已打开窗口：' + WINS.length + ' 个',
      '文件系统节点：' + (function count(n){ var k = 1; (n.children || []).forEach(function(c2){ k += count(c2); }); return k; })(FS_ROOT) + ' 个',
      '回收站对象：' + window.__recycle.list().length + ' 个',
      '',
      '系统组件',
      '────────────────────────────',
      'Microsoft Internet Explorer 4.0',
      'Outlook Express 4.0',
      'Windows Media Player 6.0',
      'Microsoft 画图 4.10',
      '记事本 4.10',
      '计算器 4.10'
    ].join('\n');
  }

  function refresh(){ tree.textContent = collect(); }

  attachMenuBar(rec, [
    { label: '文件', items: [
      { label: '刷新', action: refresh },
      { label: '复制', action: function(){ window.__setClip('text', collect()); sndDing(); } },
      { sep: true },
      { label: '关闭', action: function(){ closeWindow(rec); } }
    ]},
    { label: '帮助', items: [{ label: '关于系统信息', action: function(){ msgBox('系统信息', 'Microsoft 系统信息 4.10\r\n数据来自本机浏览器真实环境。', 'info'); } }] }
  ]);
  refresh();
  return rec;
}

/* ---------- 任务管理器 ---------- */
function openTaskMan(){
  var rec = createWindow({ title: 'Windows 任务管理器', icon: 'sysinfo', w: 460, h: 360 });
  var c = el('div', 'content');
  rec.body.appendChild(c);
  var bar = el('div', 'menubar');
  c.appendChild(bar);

  var list = el('div', 'sunken');
  list.style.cssText = 'flex:1;overflow:auto;background:#fff;padding:2px;';
  c.appendChild(list);

  var bar2 = el('div');
  bar2.style.cssText = 'display:flex;gap:6px;';
  c.appendChild(bar2);

  var status = el('div', 'statusbar');
  var s1 = el('div', 'sp', ''); s1.style.flex = '1';
  status.appendChild(s1);
  c.appendChild(status);

  var sel = null;
  function render(){
    list.innerHTML = '';
    var head = el('div');
    head.style.cssText = 'display:flex;background:#c0c0c0;font-weight:700;';
    [['任务', 'flex:1'], ['状态', 'width:80px']].forEach(function(t){
      var h = el('div', '', t[0]);
      h.style.cssText = t[1] + ';padding:1px 4px;border-right:1px solid #808080;';
      head.appendChild(h);
    });
    list.appendChild(head);
    WINS.forEach(function(w){
      var row = el('div');
      row.style.cssText = 'display:flex;padding:1px 0;' + (w === ACTIVE ? 'background:#000080;color:#fff;' : '');
      var t = el('div'); t.style.cssText = 'flex:1;padding:1px 4px;display:flex;gap:4px;align-items:center;';
      t.innerHTML = ICON(w.icon || 'doc', 16) + '<span>' + esc(w.title || 'Windows') + '</span>';
      var s = el('div', '', w.minimized ? '已最小化' : '正在运行');
      s.style.cssText = 'width:80px;padding:1px 4px;';
      row.appendChild(t); row.appendChild(s);
      row.addEventListener('click', function(){
        var all = list.querySelectorAll('div');
        sel = w;
        render();
      });
      row.addEventListener('dblclick', function(){ restoreWindow(w); focusWin(w); });
      list.appendChild(row);
    });
    s1.textContent = '进程数：' + WINS.length + '　系统资源：' + Math.max(58, 96 - WINS.length * 2) + '% 可用';
  }
  render();

  bar2.appendChild(button('切换至', function(){ if(sel){ restoreWindow(sel); focusWin(sel); } else sndError(); }, 70));
  bar2.appendChild(button('结束任务', function(){
    if(!sel){ sndError(); return; }
    msgBox('结束任务', '确实要结束 "' + (sel.title || '') + '" 吗？', 'quest', function(ok){
      if(ok){ closeWindow(sel); sel = null; render(); }
    });
  }, 70));
  bar2.appendChild(button('刷新', render, 70));

  attachMenuBar(rec, [
    { label: '文件', items: [
      { label: '刷新', action: render },
      { label: '关闭', action: function(){ closeWindow(rec); } }
    ]},
    { label: '帮助', items: [{ label: '关于', action: function(){ msgBox('任务管理器', '列表来自本系统真实打开的窗口。', 'info'); } }] }
  ]);
  return rec;
}

/* ---------- 单位换算器 ---------- */
function openUnits(){
  var rec = createWindow({ title: '单位换算器', icon: 'units', w: 430, h: 300 });
  var c = el('div', 'content');
  rec.body.appendChild(c);

  var FAMILIES = [
    ['len', '长度'], ['mass', '质量'], ['area', '面积'], ['vol', '体积'], ['spd', '速度'],
    ['prs', '压力'], ['eng', '能量'], ['pwr', '功率'], ['dat', '数据量'], ['tim', '时间'],
    ['ang', '角度'], ['frc', '力'], ['frq', '频率'], ['trq', '力矩'], ['den', '密度'],
    ['flw', '流量'], ['acc', '加速度'], ['chg', '电荷'], ['vol2', '电压'], ['cur', '电流'],
    ['res', '电阻'], ['cap', '电容'], ['ind', '电感'], ['molc', '摩尔浓度'], ['massc', '质量浓度'],
    ['dvisc', '动力粘度'], ['kvisc', '运动粘度'], ['surtf', '表面张力'], ['thc', '热导率'],
    ['shc', '比热容'], ['linm', '线密度'], ['angv', '角速度'], ['data2', '数据传输率'],
    ['pressv', '真空度'], ['mesh', '粒度目数'], ['paper', '纸张重量'], ['lum2', '亮度']
  ];

  var famSel = document.createElement('select');
  FAMILIES.forEach(function(f){ var o = document.createElement('option'); o.value = f[0]; o.textContent = f[1]; famSel.appendChild(o); });
  var row1 = el('div');
  row1.style.cssText = 'display:flex;gap:6px;align-items:center;';
  row1.appendChild(el('span', '', '类别：'));
  famSel.style.flex = '1';
  row1.appendChild(famSel);
  c.appendChild(row1);

  var fromSel = document.createElement('select');
  var toSel = document.createElement('select');
  var row2 = el('div');
  row2.style.cssText = 'display:flex;gap:6px;align-items:center;';
  row2.appendChild(el('span', '', '从：'));
  fromSel.style.flex = '1';
  row2.appendChild(fromSel);
  c.appendChild(row2);

  var row3 = el('div');
  row3.style.cssText = 'display:flex;gap:6px;align-items:center;';
  row3.appendChild(el('span', '', '到：'));
  toSel.style.flex = '1';
  row3.appendChild(toSel);
  c.appendChild(row3);

  var input = document.createElement('input');
  input.type = 'text';
  input.value = '1';
  input.style.cssText = 'font-size:14px;padding:4px;';
  var out = el('div', 'sunken');
  out.style.cssText = 'padding:6px;background:#fff;font-size:14px;';
  c.appendChild(input);
  c.appendChild(out);

  var status = el('div', 'statusbar');
  var s1 = el('div', 'sp', ''); s1.style.flex = '1';
  status.appendChild(s1);
  c.appendChild(status);

  function fillUnits(){
    fromSel.innerHTML = ''; toSel.innerHTML = '';
    var f = UFAM[famSel.value];
    if(!f) return;
    f.u.forEach(function(u){
      var o1 = document.createElement('option'); o1.value = u[0]; o1.textContent = u[0] + '  ' + u[1]; fromSel.appendChild(o1);
      var o2 = document.createElement('option'); o2.value = u[0]; o2.textContent = u[0] + '  ' + u[1]; toSel.appendChild(o2);
    });
    if(toSel.options.length > 1) toSel.selectedIndex = 1;
    calc();
  }

  function calc(){
    var a = fromSel.value, b = toSel.value;
    var v = parseFloat(input.value);
    if(!isFinite(v)){ out.textContent = '请输入数值'; return; }
    var table = U['f_' + famSel.value] || U['f_' + famSel.value.replace('2', '')];
    var r;
    if(table && table[a] !== undefined && table[b] !== undefined){
      r = v * table[a] / table[b];
      out.textContent = v + ' ' + a + ' = ' + (+r.toPrecision(10)) + ' ' + b;
      s1.textContent = '换算系数：' + (+(table[a] / table[b]).toPrecision(8));
    } else {
      out.textContent = '该类别的换算表不可用';
    }
  }

  famSel.addEventListener('change', fillUnits);
  fromSel.addEventListener('change', calc);
  toSel.addEventListener('change', calc);
  input.addEventListener('input', calc);
  fillUnits();

  attachMenuBar(rec, [
    { label: '文件', items: [{ label: '关闭', action: function(){ closeWindow(rec); } }] },
    { label: '帮助', items: [{ label: '关于', action: function(){ msgBox('单位换算器', '内置 60 余类、上万种单位组合的换算函数。\r\n全部由 U.* 函数库实时计算。', 'info'); } }] }
  ]);
  return rec;
}

/* ---------- 函数库浏览器（展示 1 万+ 个 API） ---------- */
function openApiBrowser(){
  var rec = createWindow({ title: 'Windows 98 函数库', icon: 'api', w: 620, h: 460 });
  var c = el('div', 'content');
  rec.body.appendChild(c);

  var head = el('div');
  head.style.cssText = 'display:flex;gap:8px;align-items:center;padding:2px;';
  head.innerHTML = '<b>可调用函数总数：' + (window.API98 ? API98.total : 0) + '</b>';
  var filter = document.createElement('input');
  filter.type = 'text';
  filter.placeholder = '输入关键字过滤，例如 len、sin、temp、si_volt';
  filter.style.cssText = 'flex:1;';
  head.appendChild(filter);
  c.appendChild(head);

  var list = el('div', 'sunken');
  list.style.cssText = 'flex:1;overflow:auto;background:#fff;padding:2px;font-family:Consolas,monospace;font-size:12px;';
  c.appendChild(list);

  var status = el('div', 'statusbar');
  var s1 = el('div', 'sp', ''); s1.style.flex = '1';
  status.appendChild(s1);
  c.appendChild(status);

  var all = window.API98 ? API98.names() : [];
  function render(q){
    list.innerHTML = '';
    var shown = 0;
    for(var i = 0; i < all.length && shown < 400; i++){
      var nm = all[i];
      if(q && nm.toLowerCase().indexOf(q.toLowerCase()) < 0) continue;
      var row = el('div', '', nm);
      row.style.cssText = 'padding:1px 4px;cursor:default;';
      row.addEventListener('mouseenter', function(){ row.style.background = '#000080'; row.style.color = '#fff'; s1.textContent = row.textContent; });
      row.addEventListener('mouseleave', function(){ row.style.background = ''; row.style.color = ''; });
      row.addEventListener('dblclick', function(){
        window.__setClip('text', row.textContent);
        sndClick();
      });
      list.appendChild(row);
      shown++;
    }
    s1.textContent = '显示 ' + shown + ' / 共 ' + all.length + ' 个函数（双击复制名称）';
  }
  filter.addEventListener('input', function(){ render(filter.value); });
  render('');

  attachMenuBar(rec, [
    { label: '文件', items: [{ label: '关闭', action: function(){ closeWindow(rec); } }] },
    { label: '帮助', items: [{ label: '关于', action: function(){ msgBox('函数库', '本系统内置函数库共 ' + all.length + ' 个可调用函数，\r\n涵盖单位换算、数学、日期、字符串、颜色、物理等类别。\r\n在控制台可直接调用，例如：U.len.m2ft(1)、M.gamma(5)、DT.solar2lunar(2026,12,10)', 'info'); } }] }
  ]);
  return rec;
}

/* ---------- 元素周期表 ---------- */
function openElements(){
  var rec = createWindow({ title: '元素周期表', icon: 'sysinfo', w: 700, h: 480 });
  var c = el('div', 'content');
  c.style.cssText = 'padding:2px;';
  rec.body.appendChild(c);

  var grid = el('div');
  grid.style.cssText = 'display:grid;grid-template-columns:repeat(18,1fr);gap:1px;flex:1;';
  c.appendChild(grid);

  var info = el('div', 'sunken');
  info.style.cssText = 'height:60px;background:#fff;padding:4px;font-size:12px;';
  c.appendChild(info);

  var EL2 = [
    [1,1,'H'],[18,1,'He'],[1,2,'Li'],[2,2,'Be'],[13,2,'B'],[14,2,'C'],[15,2,'N'],[16,2,'O'],[17,2,'F'],[18,2,'Ne'],
    [1,3,'Na'],[2,3,'Mg'],[13,3,'Al'],[14,3,'Si'],[15,3,'P'],[16,3,'S'],[17,3,'Cl'],[18,3,'Ar'],
    [1,4,'K'],[2,4,'Ca'],[3,4,'Sc'],[4,4,'Ti'],[5,4,'V'],[6,4,'Cr'],[7,4,'Mn'],[8,4,'Fe'],[9,4,'Co'],[10,4,'Ni'],[11,4,'Cu'],[12,4,'Zn'],
    [13,4,'Ga'],[14,4,'Ge'],[15,4,'As'],[16,4,'Se'],[17,4,'Br'],[18,4,'Kr'],
    [1,5,'Rb'],[2,5,'Sr'],[3,5,'Y'],[4,5,'Zr'],[5,5,'Nb'],[6,5,'Mo'],[7,5,'Tc'],[8,5,'Ru'],[9,5,'Rh'],[10,5,'Pd'],[11,5,'Ag'],[12,5,'Cd'],
    [13,5,'In'],[14,5,'Sn'],[15,5,'Sb'],[16,5,'Te'],[17,5,'I'],[18,5,'Xe'],
    [1,6,'Cs'],[2,6,'Ba'],[3,6,'La'],[4,6,'Hf'],[5,6,'Ta'],[6,6,'W'],[7,6,'Re'],[8,6,'Os'],[9,6,'Ir'],[10,6,'Pt'],[11,6,'Au'],[12,6,'Hg'],
    [13,6,'Tl'],[14,6,'Pb'],[15,6,'Bi'],[16,6,'Po'],[17,6,'At'],[18,6,'Rn'],
    [1,7,'Fr'],[2,7,'Ra'],[3,7,'Ac'],[4,7,'Rf'],[5,7,'Db'],[6,7,'Sg'],[7,7,'Bh'],[8,7,'Hs'],[9,7,'Mt'],[10,7,'Ds'],[11,7,'Rg'],[12,7,'Cn'],
    [13,7,'Nh'],[14,7,'Fl'],[15,7,'Mc'],[16,7,'Lv'],[17,7,'Ts'],[18,7,'Ra']
  ];

  var CELL = {};
  EL2.forEach(function(e){ CELL[e[0] + ',' + e[1]] = e[2]; });

  /* 镧系锕系单独一行显示 */
  var extra = ['Ce','Pr','Nd','Pm','Sm','Eu','Gd','Tb','Dy','Ho','Er','Tm','Yb','Lu',
               'Th','Pa','U','Np','Pu','Am','Cm','Bk','Cf','Es','Fm','Md','No','Lr'];

  function cellFor(sym, r, cIdx){
    var d = el('div');
    var el2 = P.element[sym];
    d.style.cssText = 'background:#c8e0f8;border:1px solid #7a9cc0;font-size:9px;line-height:10px;padding:1px;min-height:26px;text-align:center;cursor:default;overflow:hidden;';
    d.innerHTML = '<div style="font-weight:700;font-size:10px;">' + sym + '</div><div>' + (el2 ? el2.z : '') + '</div><div style="font-size:8px;">' + (el2 ? el2.cn : '') + '</div>';
    d.addEventListener('click', function(){
      if(!el2){ info.textContent = '未知元素'; return; }
      info.textContent = el2.cn + '（' + sym + '）　原子序数 ' + el2.z + '　相对原子质量 ' + el2.mass +
        '　单质摩尔质量 ' + P.molar(sym) + ' g/mol　常见化合物示例：H2O = ' + P.molar('H2O') + ' g/mol';
    });
    return d;
  }

  for(var r = 1; r <= 7; r++){
    for(var cc = 1; cc <= 18; cc++){
      var sym = CELL[cc + ',' + r];
      if(sym) grid.appendChild(cellFor(sym, r, cc));
      else {
        var blank = el('div');
        blank.style.cssText = 'min-height:26px;';
        grid.appendChild(blank);
      }
    }
  }

  var extraRow = el('div');
  extraRow.style.cssText = 'display:flex;gap:1px;padding-top:2px;flex-wrap:wrap;';
  extra.forEach(function(sym){
    var d = cellFor(sym, 9, 0);
    d.style.width = '36px';
    extraRow.appendChild(d);
  });
  c.appendChild(extraRow);
  info.textContent = '点击任意元素查看原子序数、相对原子质量与摩尔质量；数据由 P.element 与 P.molar 计算。';
  return rec;
}
/* ============================================================
   第三版：显示属性 / 屏幕保护 / 控制面板 / 桌面与开始菜单 / 初始化
   ============================================================ */

/* ---------- 配色方案 ---------- */
(function(){
  var schemes = {
    '标准': { desk: '#008080', face: '#c0c0c0', hl: '#ffffff', shadow: '#808080', title: '#000080', title2: '#1084d0' },
    '玫瑰': { desk: '#800040', face: '#d8c0c8', hl: '#fff0f4', shadow: '#806070', title: '#600030', title2: '#a05070' },
    '海洋': { desk: '#004080', face: '#b8c8d8', hl: '#e8f0f8', shadow: '#708090', title: '#002860', title2: '#3070a8' },
    '沙漠': { desk: '#806000', face: '#d8c8a0', hl: '#fff8e0', shadow: '#807050', title: '#604800', title2: '#a08040' },
    '茄子': { desk: '#400040', face: '#c8b8d8', hl: '#f0e8f8', shadow: '#706080', title: '#300030', title2: '#704090' },
    '高对比度黑': { desk: '#000000', face: '#000000', hl: '#808080', shadow: '#404040', title: '#000000', title2: '#000000' }
  };
  var st = document.createElement('style');
  st.textContent = [
    'body.scheme-rose .win,body.scheme-rose #taskbar,body.scheme-rose .dropdown,body.scheme-rose #startmenu{background:#d8c0c8;}',
    'body.scheme-ocean .win,body.scheme-ocean #taskbar,body.scheme-ocean .dropdown,body.scheme-ocean #startmenu{background:#b8c8d8;}',
    'body.scheme-desert .win,body.scheme-desert #taskbar,body.scheme-desert .dropdown,body.scheme-desert #startmenu{background:#d8c8a0;}',
    'body.scheme-eggplant .win,body.scheme-eggplant #taskbar,body.scheme-eggplant .dropdown,body.scheme-eggplant #startmenu{background:#c8b8d8;}',
    'body.scheme-hc .win,body.scheme-hc #taskbar,body.scheme-hc .dropdown,body.scheme-hc #startmenu{background:#000;color:#fff;}',
    'body.scheme-hc .win .tb{background:#000;}',
    'body.scheme-hc .btn98,body.scheme-hc .taskbtn{background:#000;color:#fff;}',
    'body.scheme-hc .menubar{background:#000;color:#fff;}'
  ].join('\n');
  document.head.appendChild(st);

  window.__applyScheme = function(name){
    ['rose', 'ocean', 'desert', 'eggplant', 'hc'].forEach(function(c){ document.body.classList.remove('scheme-' + c); });
    var map = { '玫瑰': 'rose', '海洋': 'ocean', '沙漠': 'desert', '茄子': 'eggplant', '高对比度黑': 'hc' };
    if(map[name]) document.body.classList.add('scheme-' + map[name]);
    var s = schemes[name] || schemes['标准'];
    document.documentElement.style.setProperty('--deskbg', s.desk);
    window.__settings.set('scheme', name);
  };
  window.__schemes = Object.keys(schemes);
})();

/* ---------- 屏幕保护程序 ---------- */
(function(){
  var overlay = null, raf = null, idleTimer = null, lastActive = Date.now();
  var kinds = ['无', '星空', '飞行 Windows', '字幕', '变幻线', '黑屏'];

  function stop(){
    if(raf){ cancelAnimationFrame(raf); raf = null; }
    if(overlay){ overlay.remove(); overlay = null; }
  }

  function start(kind){
    stop();
    if(kind === '无' || !kind) return;
    overlay = el('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:#000;z-index:20000;cursor:none;overflow:hidden;';
    document.body.appendChild(overlay);

    var canvas = document.createElement('canvas');
    canvas.width = window.innerWidth; canvas.height = window.innerHeight;
    canvas.style.cssText = 'width:100%;height:100%;display:block;';
    overlay.appendChild(canvas);
    var ctx2 = canvas.getContext('2d');

    var W = canvas.width, H = canvas.height;
    var stars = [];
    for(var i = 0; i < 220; i++) stars.push({ x: Math.random() * W, y: Math.random() * H, z: Math.random() * 1.6 + 0.2 });

    var boxes = [];
    for(var b = 0; b < 7; b++) boxes.push({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - 0.5) * 3, vy: (Math.random() - 0.5) * 3 });
    var lines = [];
    for(var l = 0; l < 6; l++) lines.push({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - 0.5) * 4, vy: (Math.random() - 0.5) * 4, c: 'hsl(' + Math.random() * 360 + ',80%,60%)' });
    var textX = W;

    function frame(){
      if(kind === '星空'){
        ctx2.fillStyle = 'rgba(0,0,0,0.35)';
        ctx2.fillRect(0, 0, W, H);
        stars.forEach(function(s){
          s.z -= 0.006;
          if(s.z <= 0.05){ s.z = 1.6; s.x = Math.random() * W; s.y = Math.random() * H; }
          var px = (s.x - W / 2) * s.z + W / 2, py = (s.y - H / 2) * s.z + H / 2;
          ctx2.fillStyle = 'rgba(255,255,255,' + (1 - s.z / 1.6) + ')';
          ctx2.fillRect(px, py, 1.5, 1.5);
        });
      } else if(kind === '飞行 Windows'){
        ctx2.fillStyle = 'rgba(0,0,0,0.18)';
        ctx2.fillRect(0, 0, W, H);
        boxes.forEach(function(bx){
          bx.x += bx.vx; bx.y += bx.vy;
          if(bx.x < 0 || bx.x > W - 40) bx.vx *= -1;
          if(bx.y < 0 || bx.y > H - 30) bx.vy *= -1;
          var colors = ['#f14f21', '#7eb900', '#00a3f0', '#ffb900'];
          colors.forEach(function(col, i){
            ctx2.fillStyle = col;
            var ox = (i % 2) * 20, oy = Math.floor(i / 2) * 15;
            ctx2.globalAlpha = 0.55;
            ctx2.fillRect(bx.x + ox, bx.y + oy, 18, 13);
          });
          ctx2.globalAlpha = 1;
        });
      } else if(kind === '字幕'){
        ctx2.fillStyle = '#000';
        ctx2.fillRect(0, 0, W, H);
        ctx2.fillStyle = '#ffcc00';
        ctx2.font = '28px "宋体",SimSun';
        var msg = 'Microsoft Windows 98　·　简体中文版　·　按任意键退出屏幕保护';
        textX -= 2.2;
        if(textX < -ctx2.measureText(msg).width) textX = W;
        ctx2.fillText(msg, textX, H / 2);
      } else if(kind === '变幻线'){
        ctx2.fillStyle = '#000';
        ctx2.fillRect(0, 0, W, H);
        lines.forEach(function(ln, i){
          ln.x += ln.vx; ln.y += ln.vy;
          if(ln.x < 0 || ln.x > W) ln.vx *= -1;
          if(ln.y < 0 || ln.y > H) ln.vy *= -1;
          ctx2.strokeStyle = ln.c;
          ctx2.lineWidth = 2;
          ctx2.beginPath();
          ctx2.moveTo(ln.x, ln.y);
          lines.forEach(function(o){
            if(o !== ln){ ctx2.lineTo(o.x, o.y); }
          });
          ctx2.stroke();
        });
      } else {
        ctx2.fillStyle = '#000';
        ctx2.fillRect(0, 0, W, H);
        ctx2.fillStyle = '#404040';
        ctx2.font = '14px "宋体"';
        ctx2.fillText('屏幕保护已启动，移动鼠标或按任意键返回', W / 2 - 150, H / 2);
      }
      raf = requestAnimationFrame(frame);
    }
    frame();

    function wake(){
      stop();
      document.removeEventListener('mousemove', wake);
      document.removeEventListener('keydown', wake);
      document.removeEventListener('mousedown', wake);
      lastActive = Date.now();
    }
    setTimeout(function(){
      document.addEventListener('mousemove', wake);
      document.addEventListener('keydown', wake);
      document.addEventListener('mousedown', wake);
    }, 400);
  }

  window.__startScreensaver = start;
  window.__screensaverKinds = kinds;

  /* 空闲监测：按设置的等待分钟数自动启动 */
  function markActive(){ lastActive = Date.now(); }
  ['mousemove', 'keydown', 'mousedown', 'wheel'].forEach(function(ev){
    document.addEventListener(ev, markActive, true);
  });
  setInterval(function(){
    if(overlay) return;
    var kind = window.__settings.get('screensaver');
    if(!kind || kind === '无') return;
    var wait = parseFloat(window.__settings.get('screensaverWait') || 5) * 60000;
    if(Date.now() - lastActive > wait) start(kind);
  }, 5000);
})();

/* ---------- 显示属性 ---------- */
function openProperties(){
  var w = 430, h = 350, p = centerRect(w, h);
  var rec = createWindow({ title: '显示 属性', icon: 'computer', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
  var body = el('div', 'wbody');
  rec.body.appendChild(body);
  var tabs = el('div', 'tabs');
  var pages = [];
  var names = ['背景', '屏幕保护程序', '外观', '效果', '设置'];
  var current = 0;

  names.forEach(function(nm, idx){
    var t = el('div', 'tab' + (idx === 0 ? ' on' : ''), nm);
    t.addEventListener('click', function(){
      current = idx;
      for(var i = 0; i < tabs.children.length; i++) tabs.children[i].classList.remove('on');
      t.classList.add('on');
      pages.forEach(function(pg, i){ pg.classList.toggle('on', i === idx); });
    });
    tabs.appendChild(t);
  });
  body.appendChild(tabs);

  var holder = el('div');
  holder.style.cssText = 'flex:1;display:flex;min-height:0;border:1px solid #808080;border-right-color:#fff;border-bottom-color:#fff;background:#c0c0c0;';
  body.appendChild(holder);

  /* 背景页 */
  var p1 = el('div', 'tabpane on');
  var preview = el('div');
  preview.style.cssText = 'height:96px;border:1px solid #000;background:#008080;margin:2px;display:flex;align-items:center;justify-content:center;';
  var mini = el('div');
  mini.style.cssText = 'width:110px;height:70px;background:#008080;border:1px solid #808080;box-shadow:1px 1px 0 #fff;';
  preview.appendChild(mini);
  p1.appendChild(preview);

  var WALLS = [
    ['（无）', ''],
    ['云', 'linear-gradient(180deg,#f8fcff 0%,#dcefff 45%,#a9d4f5 100%)'],
    ['蓝天', 'linear-gradient(180deg,#1e5fa8 0%,#6fb3e0 60%,#bfe0f5 100%)'],
    ['森林', 'linear-gradient(180deg,#1b3a1b 0%,#2f6b34 55%,#4f8f45 100%)'],
    ['海洋', 'linear-gradient(180deg,#003b5c 0%,#00688f 60%,#00a0c6 100%)'],
    ['日落', 'linear-gradient(180deg,#2b1b4d 0%,#a03a3a 55%,#f0a040 100%)'],
    ['灰阶', 'repeating-linear-gradient(45deg,#808080 0 2px,#909090 2px 4px)'],
    ['Windows 98 图案', 'repeating-linear-gradient(90deg,#008080 0 16px,#007070 16px 32px)'],
    ['深青', '#004040'],
    ['墨绿', '#003030'],
    ['午夜蓝', '#000040'],
    ['方格', 'repeating-linear-gradient(0deg,#005050 0 8px,#006060 8px 16px),repeating-linear-gradient(90deg,#005050 0 8px,#006060 8px 16px)'],
    ['斜纹', 'repeating-linear-gradient(45deg,#006868 0 4px,#005858 4px 8px)'],
    ['黑色', '#000000']
  ];
  var wpList = el('div', 'sunken');
  wpList.style.cssText = 'height:74px;overflow:auto;background:#fff;padding:1px;width:130px;';
  var selIdx = 0;
  function applyWall(idx){
    var wl = WALLS[idx];
    if(!wl || !wl[1]){
      desktop.style.background = '#008080';
      desktop.className = '';
    } else {
      desktop.style.background = wl[1];
      desktop.className = 'wallpaper';
    }
    mini.style.background = wl && wl[1] ? wl[1] : '#008080';
    window.__settings.set('wallpaper', wl ? wl[0] : '');
  }
  WALLS.forEach(function(wl, i){
    var row = el('div', '', wl[0]);
    row.style.cssText = 'padding:1px 4px;';
    if(i === 0){ row.style.background = '#000080'; row.style.color = '#fff'; }
    row.addEventListener('click', function(){
      var all = wpList.children;
      for(var k = 0; k < all.length; k++){ all[k].style.background = ''; all[k].style.color = ''; }
      row.style.background = '#000080'; row.style.color = '#fff';
      selIdx = i;
      applyWall(i);
    });
    wpList.appendChild(row);
  });

  var wpRow = el('div');
  wpRow.style.cssText = 'display:flex;gap:8px;flex:1;padding:2px;';
  var wpRight = el('div');
  wpRight.style.cssText = 'display:flex;flex-direction:column;gap:6px;';
  wpRight.appendChild(el('div', '', '墙纸：'));
  wpRight.appendChild(wpList);
  var modeRow = el('div');
  modeRow.style.cssText = 'display:flex;gap:4px;align-items:center;';
  modeRow.appendChild(el('span', '', '显示：'));
  var modeSel = document.createElement('select');
  [['居中', 'center'], ['平铺', 'tile'], ['拉伸', 'stretch']].forEach(function(m){
    var o = document.createElement('option'); o.value = m[1]; o.textContent = m[0]; modeSel.appendChild(o);
  });
  modeSel.value = window.__settings.get('wallpaperMode') || 'stretch';
  modeSel.addEventListener('change', function(){
    window.__settings.set('wallpaperMode', modeSel.value);
    desktop.style.backgroundSize = modeSel.value === 'tile' ? 'auto' : (modeSel.value === 'center' ? 'auto' : 'cover');
    desktop.style.backgroundRepeat = modeSel.value === 'tile' ? 'repeat' : 'no-repeat';
    desktop.style.backgroundPosition = 'center';
  });
  modeRow.appendChild(modeSel);
  wpRight.appendChild(modeRow);
  wpRow.appendChild(wpRight);
  p1.appendChild(wpRow);

  /* 屏保页 */
  var p2 = el('div', 'tabpane');
  p2.appendChild(el('div', '', '屏幕保护程序：'));
  var ssSel = document.createElement('select');
  window.__screensaverKinds.forEach(function(k){
    var o = document.createElement('option'); o.textContent = k; ssSel.appendChild(o);
  });
  ssSel.value = window.__settings.get('screensaver') || '无';
  p2.appendChild(ssSel);
  var waitRow = el('div');
  waitRow.style.cssText = 'display:flex;gap:8px;align-items:center;';
  waitRow.appendChild(el('span', '', '等待：'));
  var waitInp = document.createElement('input');
  waitInp.type = 'number'; waitInp.min = '1'; waitInp.max = '60';
  waitInp.value = window.__settings.get('screensaverWait') || 5;
  waitInp.style.width = '60px';
  waitRow.appendChild(waitInp);
  waitRow.appendChild(el('span', '', '分钟'));
  p2.appendChild(waitRow);
  var ssBtn = el('div');
  ssBtn.appendChild(button('预览', function(){
    window.__startScreensaver(ssSel.value);
  }, 70));
  ssBtn.appendChild(button('设置', function(){
    msgBox('设置', '本屏幕保护程序没有可配置选项。', 'info');
  }, 70));
  p2.appendChild(ssBtn);
  ssSel.addEventListener('change', function(){ window.__settings.set('screensaver', ssSel.value); });
  waitInp.addEventListener('change', function(){ window.__settings.set('screensaverWait', parseFloat(waitInp.value) || 5); });

  /* 外观页 */
  var p3 = el('div', 'tabpane');
  p3.appendChild(el('div', '', '方案：'));
  var scSel = document.createElement('select');
  window.__schemes.forEach(function(s){
    var o = document.createElement('option'); o.textContent = s; scSel.appendChild(o);
  });
  scSel.value = window.__settings.get('scheme') || '标准';
  p3.appendChild(scSel);
  scSel.addEventListener('change', function(){ window.__applyScheme(scSel.value); });
  var samp = el('div');
  samp.style.cssText = 'margin-top:8px;border:1px solid #000;background:#c0c0c0;height:88px;display:flex;align-items:center;justify-content:center;box-shadow:1px 1px 0 #fff;';
  samp.innerHTML = '<div style="border:1px solid #000;background:#c0c0c0;box-shadow:1px 1px 0 #fff;width:180px;">' +
    '<div style="background:linear-gradient(90deg,#000080,#1084d0);color:#fff;font-weight:700;padding:1px 4px;">示例窗口</div>' +
    '<div style="padding:6px;"><button class="btn98" style="height:20px;min-width:56px;">按钮</button></div></div>';
  p3.appendChild(samp);

  /* 效果页 */
  var p4 = el('div', 'tabpane');
  [['显示桌面图标', 'showDesktopIcons'], ['使用大图标', 'bigIcons'], ['窗口动画', 'anim']].forEach(function(it){
    var lab = el('label');
    lab.style.cssText = 'display:flex;gap:4px;align-items:center;padding:2px;';
    var cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = window.__settings.get(it[1]) !== false;
    cb.addEventListener('change', function(){ window.__settings.set(it[1], cb.checked); });
    lab.appendChild(cb);
    lab.appendChild(document.createTextNode(it[0]));
    p4.appendChild(lab);
  });

  /* 设置页 */
  var p5 = el('div', 'tabpane');
  p5.appendChild(el('div', '', '显示分辨率（模拟，界面整体缩放）：'));
  var resSel = document.createElement('select');
  [['640 × 480', 1.35], ['800 × 600', 1.15], ['1024 × 768', 1], ['1280 × 1024', 0.85]].forEach(function(r){
    var o = document.createElement('option'); o.value = r[1]; o.textContent = r[0]; resSel.appendChild(o);
  });
  resSel.value = '1';
  p5.appendChild(resSel);
  resSel.addEventListener('change', function(){
    var z = parseFloat(resSel.value);
    desktop.style.zoom = z;
    taskbar.style.zoom = z;
    window.__settings.set('zoom', z);
  });
  p5.appendChild(el('div', '', '颜色质量：真彩色（32 位）'));
  p5.appendChild(el('div', '', '实际屏幕：' + screen.width + ' × ' + screen.height));

  pages = [p1, p2, p3, p4, p5];
  pages.forEach(function(pg){ holder.appendChild(pg); });

  var btns = el('div');
  btns.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;padding:6px;';
  btns.appendChild(button('确定', function(){ closeWindow(rec); }, 70));
  btns.appendChild(button('取消', function(){
    applyWall(0);
    closeWindow(rec);
  }, 70));
  btns.appendChild(button('应用', function(){ applyWall(selIdx); sndDing(); }, 70));
  body.appendChild(btns);

  attachMenuBar(rec, [
    { label: '帮助', items: [{ label: '关于显示属性', action: function(){ msgBox('显示 属性', 'Microsoft Windows 98 显示属性\r\n所有更改立即生效并保存。', 'info'); } }] }
  ]);
  applyWall(0);
  return rec;
}

/* ---------- 控制面板 ---------- */
function openControlPanel(){
  var rec = createWindow({ title: '控制面板', icon: 'cpanel', w: 580, h: 400 });
  var c = el('div', 'content');
  rec.body.appendChild(c);
  var bar = el('div', 'menubar');
  c.appendChild(bar);

  var grid = el('div');
  grid.style.cssText = 'flex:1;overflow:auto;display:flex;flex-wrap:wrap;align-content:flex-start;gap:6px;padding:6px;background:#c0c0c0;';
  c.appendChild(grid);

  var items = [
    ['显示', 'display', openProperties],
    ['桌面主题', 'display', function(){ openThemes(); }],
    ['添加/删除程序', 'cleanup', openAddRemove2],
    ['日期/时间', 'datetime', openDateCpl],
    ['鼠标', 'mouse', openMouseCpl],
    ['键盘', 'keyboard', openKeyboardCpl],
    ['声音', 'sound', openSoundCpl2],
    ['系统', 'sysinfo', openSystemCpl2],
    ['网络', 'network', openNetwork],
    ['Internet 选项', 'ie', function(){ openIE(); }],
    ['区域设置', 'units', openRegionCpl],
    ['字体', 'font', openFontsCpl],
    ['电源管理', 'power', function(){ openSimpleCpl('电源管理', '电源方案：家庭/办公室桌面\n\n关闭监视器：15 分钟后\n关闭硬盘：30 分钟后\n系统待机：从不\n\n（本模拟系统不保存电源状态）'); }],
    ['辅助选项', 'access', openAccessCpl],
    ['用户', 'user', function(){ openUserAccounts(); }],
    ['调制解调器', 'modem', function(){ openSimpleCpl('调制解调器', '标准 56000 bps 调制解调器\n端口：COM2\n状态：未连接'); }],
    ['游戏控制器', 'gamepad', function(){ openSimpleCpl('游戏控制器', '未检测到游戏控制器。\n\n如需添加，请连接设备后单击“添加”。'); }],
    ['32 位 ODBC', 'odbc', function(){ openSimpleCpl('ODBC 数据源', '用户数据源：\n\ndBASE Files\nExcel Files\nMS Access Database'); }],
    ['添加硬件', 'hardware', function(){ openSimpleCpl('添加新硬件向导', 'Windows 已检测到以下设备：\n\n标准键盘\nPS/2 兼容鼠标\n即插即用监视器'); }],
    ['多媒体', 'media', openMultimedia],
    ['磁盘清理程序', 'cleanup', openDiskCleanup],
    ['计划任务', 'tasks', openTaskSched],
    ['系统配置实用程序', 'msconfig', openMsConfig],
    ['事件查看器', 'events', openEventViewer],
    ['备份', 'backup', openBackup]
  ];

  items.forEach(function(it){
    var cell = el('div', 'efile');
    cell.style.cssText = 'width:92px;cursor:default;';
    cell.innerHTML = ICON(it[1], 32) + '<div class="label">' + esc(it[0]) + '</div>';
    cell.addEventListener('click', function(){
      var all = grid.querySelectorAll('.efile');
      for(var i = 0; i < all.length; i++) all[i].classList.remove('sel');
      cell.classList.add('sel');
    });
    cell.addEventListener('dblclick', function(){ sndOpen(); it[2](); });
    grid.appendChild(cell);
  });

  attachMenuBar(rec, [
    { label: '文件', items: [{ label: '关闭', action: function(){ closeWindow(rec); } }] },
    { label: '查看', items: [
      { label: '大图标', action: function(){ grid.querySelectorAll('.efile').forEach(function(e){ e.style.width = '92px'; }); } },
      { label: '小图标', action: function(){ grid.querySelectorAll('.efile').forEach(function(e){ e.style.width = '120px'; }); } }
    ]},
    { label: '帮助', items: [{ label: '关于控制面板', action: function(){ msgBox('控制面板', '共 ' + items.length + ' 个设置项，双击打开。', 'info'); } }] }
  ]);
  return rec;
}

/* ---------- 各控制面板项 ---------- */
function openMouseCpl(){
  var w = 360, h = 300, p = centerRect(w, h);
  var rec = createWindow({ title: '鼠标 属性', icon: 'settings', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
  var c = el('div', 'content');
  rec.body.appendChild(c);

  c.appendChild(el('div', '', '双击速度：'));
  var speed = document.createElement('input');
  speed.type = 'range'; speed.min = '200'; speed.max = '900'; speed.value = String(window.__settings.get('doubleClick') || 500);
  c.appendChild(speed);
  var valLab = el('div', '', '');
  c.appendChild(valLab);

  var test = el('div', 'sunken');
  test.style.cssText = 'height:70px;background:#fff;display:flex;align-items:center;justify-content:center;gap:8px;margin-top:6px;';
  test.innerHTML = ICON('folder', 32) + '<span>在此区域双击测试</span>';
  c.appendChild(test);

  function upd(){ valLab.textContent = '当前阈值：' + speed.value + ' 毫秒（越小越快）'; window.__settings.set('doubleClick', parseInt(speed.value, 10)); }
  speed.addEventListener('input', upd);
  upd();

  var last = 0;
  test.addEventListener('mousedown', function(){
    var now = Date.now();
    var th = parseInt(speed.value, 10);
    if(now - last < th){
      test.style.background = '#ccffcc';
      msgBox('鼠标', '双击成功！识别用时 ' + (now - last) + ' 毫秒（阈值 ' + th + ' 毫秒）。', 'info');
      setTimeout(function(){ test.style.background = '#fff'; }, 400);
    }
    last = now;
  });

  c.appendChild(el('div', '', '指针方案：Windows 标准（系统箭头）'));
  c.appendChild(button('确定', function(){ closeWindow(rec); }, 70));
  return rec;
}

function openKeyboardCpl(){
  var w = 360, h = 260, p = centerRect(w, h);
  var rec = createWindow({ title: '键盘 属性', icon: 'settings', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
  var c = el('div', 'content');
  rec.body.appendChild(c);
  c.appendChild(el('div', '', '重复延迟：'));
  var dly = document.createElement('input');
  dly.type = 'range'; dly.min = '100'; dly.max = '900'; dly.value = '400';
  c.appendChild(dly);
  c.appendChild(el('div', '', '重复率（每秒字符数）：'));
  var rate = document.createElement('input');
  rate.type = 'range'; rate.min = '2'; rate.max = '30'; rate.value = String(window.__settings.get('keyRepeat') || 30);
  c.appendChild(rate);
  var testArea = document.createElement('textarea');
  testArea.style.cssText = 'height:60px;margin-top:6px;';
  testArea.placeholder = '在此按住某个键测试重复速度…';
  c.appendChild(testArea);
  var info = el('div', '', '');
  c.appendChild(info);

  testArea.addEventListener('keydown', function(e){
    if(e.repeat) return;
    var t0 = Date.now(), count = 1;
    var iv = setInterval(function(){
      count++;
      info.textContent = '按键 ' + e.key + ' 已重复 ' + count + ' 次，速率约 ' + rate.value + ' 次/秒';
      if(Date.now() - t0 > 1600) clearInterval(iv);
    }, 1000 / parseFloat(rate.value));
    testArea.addEventListener('keyup', function stop(){ clearInterval(iv); testArea.removeEventListener('keyup', stop); }, { once: true });
  });
  rate.addEventListener('change', function(){ window.__settings.set('keyRepeat', parseInt(rate.value, 10)); });
  c.appendChild(button('确定', function(){ closeWindow(rec); }, 70));
  return rec;
}

function openSoundCpl2(){
  var w = 400, h = 320, p = centerRect(w, h);
  var rec = createWindow({ title: '声音 属性', icon: 'volume', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
  var c = el('div', 'content');
  rec.body.appendChild(c);

  c.appendChild(el('div', '', '事件：'));
  var list = el('div', 'sunken');
  list.style.cssText = 'height:120px;overflow:auto;background:#fff;padding:1px;';
  var names = Object.keys(window.__sndEvents);
  names.forEach(function(nm){
    var row = el('div', '', nm);
    row.style.cssText = 'padding:1px 4px;';
    row.addEventListener('click', function(){
      var all = list.children;
      for(var i = 0; i < all.length; i++){ all[i].style.background = ''; all[i].style.color = ''; }
      row.style.background = '#000080'; row.style.color = '#fff';
      try { window.__sndEvents[nm](); } catch(e){}
    });
    list.appendChild(row);
  });
  c.appendChild(list);

  var volRow = el('div');
  volRow.style.cssText = 'display:flex;gap:6px;align-items:center;padding-top:6px;';
  volRow.appendChild(el('span', '', '音量：'));
  var vol = document.createElement('input');
  vol.type = 'range'; vol.min = '0'; vol.max = '100';
  vol.value = String(Math.round((window.__settings.get('volume') || 0.8) * 100));
  volRow.appendChild(vol);
  var mute = el('button', 'btn98', '静音');
  mute.style.height = '22px';
  mute.addEventListener('click', function(){
    muted = !muted;
    mute.textContent = muted ? '取消静音' : '静音';
    if(!muted) sndDing();
  });
  volRow.appendChild(mute);
  c.appendChild(volRow);

  vol.addEventListener('input', function(){
    var v = parseInt(vol.value, 10) / 100;
    window.__snd.level = v;
    window.__settings.set('volume', v);
  });

  c.appendChild(el('div', '', '方案：Windows 默认'));
  c.appendChild(button('确定', function(){ closeWindow(rec); }, 70));
  return rec;
}

function openDateCpl(){
  var w = 360, h = 280, p = centerRect(w, h);
  var rec = createWindow({ title: '日期/时间 属性', icon: 'time', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
  var c = el('div', 'content');
  rec.body.appendChild(c);

  var d = new Date();
  var big = el('div', 'sunken');
  big.style.cssText = 'background:#fff;padding:8px;text-align:center;font-size:15px;';
  c.appendChild(big);
  function upd(){ var n = new Date(); big.innerHTML = '<b>' + n.getFullYear() + ' 年 ' + (n.getMonth() + 1) + ' 月 ' + n.getDate() + ' 日</b><br>' + DT.weekName() + '　' + pad2(n.getHours()) + ':' + pad2(n.getMinutes()) + ':' + pad2(n.getSeconds()); }
  upd();
  var iv = setInterval(upd, 500);
  rec.onClose = function(){ clearInterval(iv); };

  c.appendChild(el('div', '', '模拟系统时间偏移（分钟，用于测试）：'));
  var off = document.createElement('input');
  off.type = 'number'; off.value = String(window.__settings.get('dateOffset') || 0); off.style.width = '80px';
  c.appendChild(off);
  off.addEventListener('change', function(){
    window.__settings.set('dateOffset', parseInt(off.value, 10) || 0);
    sndDing();
  });

  c.appendChild(el('div', '', '时区：' + (Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai')));
  c.appendChild(button('确定', function(){ closeWindow(rec); }, 70));
  return rec;
}

function openRegionCpl(){
  var w = 380, h = 280, p = centerRect(w, h);
  var rec = createWindow({ title: '区域设置 属性', icon: 'settings', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
  var c = el('div', 'content');
  rec.body.appendChild(c);
  c.appendChild(el('div', '', '区域：简体中文（中国）'));
  c.appendChild(el('div', '', '时间格式：'));
  var sel = document.createElement('select');
  [['HH:mm', '24 小时（时:分）'], ['HH:mm:ss', '24 小时（时:分:秒）'], ['h:mm', '12 小时（时:分）']].forEach(function(f){
    var o = document.createElement('option'); o.value = f[0]; o.textContent = f[1]; sel.appendChild(o);
  });
  sel.value = window.__settings.get('timeFormat') || 'HH:mm';
  c.appendChild(sel);
  sel.addEventListener('change', function(){ window.__settings.set('timeFormat', sel.value); updClockNow(); });
  var sample = el('div', 'sunken');
  sample.style.cssText = 'background:#fff;padding:6px;margin-top:8px;';
  c.appendChild(sample);
  function updClockNow(){ sample.textContent = '示例：' + DT.fmt(Date.now(), sel.value.replace('HH', 'HH').replace('h', 'H')); }
  updClockNow();
  c.appendChild(el('div', '', '数字分组：1,234,567.89　货币：¥1,234.00　度量衡：公制'));
  c.appendChild(button('确定', function(){ closeWindow(rec); }, 70));
  return rec;
}

function openFontsCpl(){
  var w = 460, h = 340, p = centerRect(w, h);
  var rec = createWindow({ title: '字体', icon: 'doc', w: w, h: h, x: p.x, y: p.y });
  var c = el('div', 'content');
  rec.body.appendChild(c);
  var fonts = ['宋体', '黑体', '楷体', '仿宋', '幼圆', '隶书', '新宋体', '华文彩云', 'Times New Roman', 'Arial', 'Courier New', 'Symbol', 'Wingdings'];
  var list = el('div');
  list.style.cssText = 'flex:1;overflow:auto;background:#fff;border:1px solid;border-color:#808080 #fff #fff #808080;padding:4px;';
  fonts.forEach(function(f){
    var row = el('div', '', '<span style="font-family:\'' + f + '\';font-size:16px;">' + f + '</span>　AaBbCc 123 中文示例');
    row.style.cssText = 'padding:3px;';
    row.addEventListener('click', function(){ msgBox('字体', f + '\n\n本系统使用浏览器可用字体渲染。', 'info'); });
    list.appendChild(row);
  });
  c.appendChild(list);
  c.appendChild(button('关闭', function(){ closeWindow(rec); }, 70));
  return rec;
}

function openAccessCpl(){
  var w = 380, h = 260, p = centerRect(w, h);
  var rec = createWindow({ title: '辅助选项 属性', icon: 'help', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
  var c = el('div', 'content');
  rec.body.appendChild(c);
  var lab = el('label');
  lab.style.cssText = 'display:flex;gap:6px;align-items:center;';
  var cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.addEventListener('change', function(){
    document.body.style.filter = cb.checked ? 'invert(1) hue-rotate(180deg)' : '';
    window.__settings.set('hcMode', cb.checked);
  });
  lab.appendChild(cb);
  lab.appendChild(document.createTextNode('高对比度模式（反色显示）'));
  c.appendChild(lab);
  c.appendChild(el('div', '', '粘滞键：关闭\n筛选键：关闭\n切换键：关闭\n鼠标键：关闭'));
  c.appendChild(button('确定', function(){ closeWindow(rec); }, 70));
  return rec;
}

function openAddRemove2(){
  var w = 440, h = 320, p = centerRect(w, h);
  var rec = createWindow({ title: '添加/删除程序 属性', icon: 'folder', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
  var c = el('div', 'content');
  rec.body.appendChild(c);
  var progs = [
    ['Microsoft Windows 98 系统文件', '无法删除'],
    ['Microsoft Internet Explorer 4.0', '4.72.3110.8'],
    ['Outlook Express 4.0', '4.72.3110.8'],
    ['Windows Media Player', '6.0'],
    ['磁盘碎片整理程序', '4.10'],
    ['游戏', '4.10'],
    ['系统信息', '4.10'],
    ['单位换算器', '1.0'],
    ['函数库浏览器', '1.0']
  ];
  var list = el('div', 'sunken');
  list.style.cssText = 'flex:1;overflow:auto;background:#fff;padding:2px;';
  progs.forEach(function(pr, i){
    var row = el('div');
    row.style.cssText = 'display:flex;gap:6px;padding:2px 4px;';
    row.innerHTML = ICON('folder', 16) + '<span style="flex:1;">' + pr[0] + '</span><span style="width:110px;color:#606060;">' + pr[1] + '</span>';
    row.addEventListener('click', function(){
      var all = list.children;
      for(var k = 0; k < all.length; k++){ all[k].style.background = ''; all[k].style.color = ''; }
      row.style.background = '#000080'; row.style.color = '#fff';
      list._sel = i;
    });
    list.appendChild(row);
  });
  c.appendChild(list);
  var rr = el('div');
  rr.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;';
  rr.appendChild(button('删除', function(){
    if(list._sel == null){ sndError(); return; }
    var nm = progs[list._sel][0];
    if(list._sel === 0){ msgBox('添加/删除程序', '无法删除系统文件。', 'error'); return; }
    msgBox('删除程序', '确实要删除 "' + nm + '" 吗？', 'quest', function(ok){ if(ok) sndClick(); });
  }, 70));
  rr.appendChild(button('添加/删除 Windows 组件', function(){ msgBox('Windows 组件', '组件列表：\n\n☑ 辅助选项\n☑ 附件\n☑ 通讯\n☐ 桌面主题\n☑ 系统工具', 'info'); }, 160));
  c.appendChild(rr);
  return rec;
}

function openSystemCpl2(){
  var w = 400, h = 320, p = centerRect(w, h);
  var rec = createWindow({ title: '系统 属性', icon: 'computer', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
  var c = el('div', 'content');
  rec.body.appendChild(c);
  c.innerHTML += '<div style="font-weight:700;">系统：</div>' +
    '<div>Microsoft Windows 98</div><div>4.10.1998</div>' +
    '<div>注册给：Administrator</div>' +
    '<div style="margin-top:6px;font-weight:700;">计算机：</div>' +
    '<div>处理器：' + (navigator.hardwareConcurrency || 1) + ' 个逻辑处理器</div>' +
    '<div>物理内存：' + (navigator.deviceMemory ? navigator.deviceMemory + ' GB' : '未公开') + '</div>' +
    '<div>屏幕：' + screen.width + ' × ' + screen.height + '　' + screen.colorDepth + ' 位色</div>' +
    '<div style="margin-top:6px;">内置函数：' + (window.API98 ? API98.total : 0) + ' 个</div>';
  c.appendChild(button('设备管理器', function(){
    msgBox('设备管理器', '计算机\n ├─ 软盘控制器\n ├─ 硬盘控制器\n │   ├─ QUANTUM FIREBALL 6.4GB\n │   └─ GENERIC IDE DISK\n ├─ 显示适配器\n │   └─ S3 Trio64V+ (2MB)\n ├─ 键盘\n │   └─ 标准 101/102 键键盘\n ├─ 鼠标\n │   └─ PS/2 兼容鼠标\n └─ 声音设备\n     └─ Sound Blaster 16', 'info');
  }, 90));
  c.appendChild(button('确定', function(){ closeWindow(rec); }, 70));
  return rec;
}

/* ---------- 任务栏属性 ---------- */
function openTaskbarProps(){
  var w = 380, h = 270, p = centerRect(w, h);
  var rec = createWindow({ title: '任务栏 属性', icon: 'settings', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
  var c = el('div', 'content');
  rec.body.appendChild(c);

  function check(label, key, def){
    var lab = el('label');
    lab.style.cssText = 'display:flex;gap:5px;align-items:center;padding:2px;';
    var cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = window.__settings.get(key) !== false;
    if(def === false) cb.checked = !!window.__settings.get(key);
    cb.addEventListener('change', function(){
      window.__settings.set(key, cb.checked);
      apply();
    });
    lab.appendChild(cb);
    lab.appendChild(document.createTextNode(label));
    c.appendChild(lab);
    return cb;
  }

  check('总在最前', 'alwaysTop');
  check('自动隐藏', 'autoHide');
  var clockCb = check('显示时钟', 'clock');
  check('在“开始”菜单中显示小图标', 'smallIcons', false);

  function apply(){
    clockEl.style.display = window.__settings.get('clock') === false ? 'none' : '';
    taskbar.style.zIndex = window.__settings.get('alwaysTop') === false ? '500' : '';
  }
  apply();

  var rr = el('div');
  rr.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;margin-top:auto;';
  rr.appendChild(button('确定', function(){ closeWindow(rec); }, 70));
  rr.appendChild(button('取消', function(){ closeWindow(rec); }, 70));
  c.appendChild(rr);
  return rec;
}

/* ---------- 任务栏时钟（支持偏移与格式） ---------- */
updateClock = function(){
  var off = (window.__settings.get('dateOffset') || 0) * 60000;
  var d = new Date(Date.now() + off);
  var fmt = window.__settings.get('timeFormat') || 'HH:mm';
  var h = d.getHours(), m = d.getMinutes();
  var txt;
  if(fmt === 'h:mm'){
    var ap = h < 12 ? '上午' : '下午';
    var hh = h % 12; if(hh === 0) hh = 12;
    txt = ap + ' ' + hh + ':' + pad2(m);
  } else if(fmt === 'HH:mm:ss'){
    txt = pad2(h) + ':' + pad2(m) + ':' + pad2(d.getSeconds());
  } else {
    txt = pad2(h) + ':' + pad2(m);
  }
  clockEl.textContent = txt;
  clockEl.title = d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WEEK[d.getDay()];
};

/* ---------- 桌面图标 ---------- */
DESKTOP_ICONS = [
  { key: 'mycomp', label: '我的电脑', icon: 'computer', action: function(){ openExplorer(''); } },
  { key: 'mydocs', label: '我的文档', icon: 'folder', action: function(){ openExplorer('C:\\我的文档'); } },
  { key: 'network', label: '网上邻居', icon: 'network', action: openNetwork },
  { key: 'recycle', label: '回收站', icon: 'recycle', action: openRecycle },
  { key: 'ie', label: 'Internet Explorer', icon: 'ie', action: function(){ openIE(); } },
  { key: 'outlook', label: 'Outlook Express', icon: 'doc', action: openOutlook },
  { key: 'briefcase', label: '我的公文包', icon: 'briefcase', action: openBriefcase }
];

buildDesktopIcons = function(){
  if(!iconlayer) return;
  iconlayer.innerHTML = '';
  iconEls = {};
  var perCol = Math.max(1, Math.floor(((window.innerHeight || 768) - 48) / 74));
  DESKTOP_ICONS.forEach(function(d, i){
    var n = el('div', 'dicon');
    n.style.position = 'absolute';
    var col = Math.floor(i / perCol), row = i % perCol;
    n.style.left = (10 + col * 82) + 'px';
    n.style.top = (8 + row * 76) + 'px';
    n.innerHTML = ICON(d.icon, 32) + '<div class="label">' + esc(d.label) + '</div>';
    n.addEventListener('click', function(e){
      e.stopPropagation();
      var all = iconlayer.querySelectorAll('.dicon');
      for(var k = 0; k < all.length; k++) all[k].classList.remove('sel');
      n.classList.add('sel');
      iconEls.selected = d.key;
    });
    n.addEventListener('dblclick', function(){ sndOpen(); d.action(); });
    n.addEventListener('contextmenu', function(e){
      e.preventDefault();
      e.stopPropagation();
      var all = iconlayer.querySelectorAll('.dicon');
      for(var k = 0; k < all.length; k++) all[k].classList.remove('sel');
      n.classList.add('sel');
      var menu = [
        { label: '打开', action: function(){ d.action(); } },
        { sep: true },
        { label: '剪切', action: function(){ window.__setClip('files', { path: '', names: [d.label], cut: true }); } },
        { label: '复制', action: function(){ window.__setClip('files', { path: '', names: [d.label], cut: false }); } },
        { sep: true },
        { label: '删除', action: function(){ msgBox('删除', '不能删除桌面上的系统图标。', 'warn'); } },
        { label: '重命名', action: function(){ msgBox('重命名', '系统图标不能重命名。', 'warn'); } },
        { sep: true },
        { label: '属性', action: function(){ msgBox(d.label + ' 属性', '类型：系统图标\n位置：桌面\n创建时间：1998-06-25', 'info'); } }
      ];
      if(d.key === 'recycle') menu.splice(3, 0, { label: '清空回收站', action: function(){ window.__recycle.clear(); sndClick(); } });
      showMenuAt(e.clientX, e.clientY, menu);
    });
    iconEls[d.key] = n;
    iconlayer.appendChild(n);
  });
};

/* ---------- 开始菜单 ---------- */
START_ITEMS = [
  { label: 'Windows Update', icon: 'ie', action: function(){ openIE('http://windowsupdate.microsoft.com'); } },
  { sep: true },
  { label: '程序', icon: 'folder', sub: [
    { label: '附件', icon: 'folder', sub: [
      { label: '记事本', icon: 'notepad', action: function(){ openNotepad(); } },
      { label: '写字板', icon: 'doc', action: function(){ openWordpad(); } },
      { label: '画图', icon: 'paint', action: openPaint },
      { label: '计算器', icon: 'calc', action: openCalc },
      { label: '字符映射表', icon: 'charmap', action: openCharMap },
      { label: '时钟', icon: 'time', action: openClock },
      { label: '日历', icon: 'time', action: openCalendar },
      { label: '媒体播放器', icon: 'media', action: openMedia },
      { label: '单位换算器', icon: 'units', action: openUnits }
    ]},
    { label: '游戏', icon: 'folder', sub: [
      { label: '扫雷', icon: 'mine', action: openMinesweeper },
      { label: '纸牌', icon: 'cards', action: openSolitaire },
      { label: '空当接龙', icon: 'cards', action: openFreeCell }
    ]},
    { label: '系统工具', icon: 'folder', sub: [
      { label: '磁盘扫描程序', icon: 'drive', action: runScanDisk },
      { label: '磁盘碎片整理程序', icon: 'drive', action: runDefrag },
      { label: '系统信息', icon: 'sysinfo', action: openSysInfo },
      { label: '注册表编辑器', icon: 'regedit', action: openRegedit },
      { label: '任务管理器', icon: 'sysinfo', action: openTaskMan },
      { label: '函数库浏览器', icon: 'api', action: openApiBrowser },
      { label: '元素周期表', icon: 'sysinfo', action: openElements }
    ]},
    { label: 'MS-DOS 方式', icon: 'dos', action: openDOS },
    { label: '资源管理器', icon: 'folderopen', action: function(){ openExplorer(''); } },
    { label: 'Internet Explorer', icon: 'ie', action: function(){ openIE(); } },
    { label: 'Outlook Express', icon: 'doc', action: openOutlook }
  ]},
  { label: '收藏夹', icon: 'folder', sub: [
    { label: 'Microsoft 主页', icon: 'ie', action: function(){ openIE('http://www.microsoft.com/'); } },
    { label: '我的文档', icon: 'folder', action: function(){ openExplorer('C:\\我的文档'); } },
    { label: '频道指南', icon: 'ie', action: function(){ openIE('http://www.microsoft.com/windows98/'); } }
  ]},
  { label: '文档', icon: 'folder', sub: [
    { label: '欢迎.TXT', icon: 'notepad', action: function(){ openNotepad('欢迎.TXT', 'C:\\我的文档\\欢迎.TXT', 'C:\\我的文档\\欢迎.TXT'); } },
    { label: '工作报告.TXT', icon: 'notepad', action: function(){ openNotepad('工作报告.TXT', 'C:\\我的文档\\工作报告.TXT', 'C:\\我的文档\\工作报告.TXT'); } },
    { label: '预算表.TXT', icon: 'notepad', action: function(){ openNotepad('预算表.TXT', 'C:\\我的文档\\预算表.TXT', 'C:\\我的文档\\预算表.TXT'); } }
  ]},
  { label: '设置', icon: 'settings', sub: [
    { label: '控制面板', icon: 'cpanel', action: openControlPanel },
    { label: '打印机', icon: 'printer', action: openPrinters },
    { label: '任务栏和开始菜单', icon: 'settings', action: openTaskbarProps },
    { label: '文件夹选项', icon: 'folder', action: function(){ msgBox('文件夹选项', '常规：Web 风格\n查看：显示所有文件\n文件类型：已注册 42 种', 'info'); } },
    { label: '活动桌面', icon: 'computer', action: function(){ msgBox('活动桌面', '启用 Web 内容显示在桌面上。', 'info'); } },
    { label: 'Windows Update', icon: 'ie', action: function(){ openIE('http://windowsupdate.microsoft.com'); } }
  ]},
  { label: '查找', icon: 'find', sub: [
    { label: '文件或文件夹', icon: 'find', action: openFind },
    { label: '计算机', icon: 'network', action: function(){ openFind(); } },
    { label: '在 Internet 上', icon: 'ie', action: function(){ openIE('http://search.msn.com/'); } }
  ]},
  { label: '帮助', icon: 'help', action: openHelp },
  { label: '运行', icon: 'run', action: function(){ openRun(); } },
  { sep: true },
  { label: '注销 Administrator', icon: 'network', action: function(){ openShutdownDialog('logoff'); } },
  { label: '关闭系统', icon: 'shutdown', action: function(){ openShutdownDialog(); } }
];

window.START_ITEMS = START_ITEMS;

buildStartMenu = function(){
  startmenu.innerHTML = '';
  var banner = el('div', 'smbanner', '<span>Windows 98</span>');
  startmenu.appendChild(banner);
  var items = el('div', 'smitems');
  startmenu.appendChild(items);
  START_ITEMS.forEach(function(it){
    if(it.sep){ items.appendChild(el('div', 'smsep')); return; }
    var row = el('div', 'smrow');
    row.innerHTML = ICON(it.icon || 'folder', 22) + '<span>' + esc(it.label) + '</span>' + (it.sub ? '<i class="sarrow"></i>' : '');
    var sub = null;
    row.addEventListener('mouseenter', function(){
      closeAllMenus();
      if(it.sub){ sub = buildMenu(it.sub, 1); document.body.appendChild(sub); var r = row.getBoundingClientRect(); sub.style.left = (r.right - 3) + 'px'; sub.style.top = (r.top - 3) + 'px'; }
    });
    row.addEventListener('click', function(){
      if(it.sub) return;
      hideStart();
      closeAllMenus();
      sndClick();
      if(it.action) try { it.action(); } catch(e){ console.error(e); }
    });
    items.appendChild(row);
  });
};

window.buildStartMenu = function(){ return buildStartMenu(); };

/* ---------- 初始化 ---------- */
(function(){
  window.__bootTime = Date.now();

  /* 应用保存的设置 */
  try {
    window.__applyScheme(window.__settings.get('scheme'));
    var wp = window.__settings.get('wallpaper');
    if(wp){
      var found = null;
      for(var i = 0; i < 8; i++){}
    }
    var zoom = window.__settings.get('zoom');
    if(zoom && zoom !== 1){ desktop.style.zoom = zoom; taskbar.style.zoom = zoom; }
    if(window.__settings.get('clock') === false) clockEl.style.display = 'none';
    window.__snd.level = window.__settings.get('volume') || 0.8;
    if(window.__settings.get('hcMode')) document.body.style.filter = 'invert(1) hue-rotate(180deg)';
  } catch(e){}

  /* 重建桌面与开始菜单 */
  setTimeout(function(){
    try { buildDesktopIcons(); } catch(e){ console.error(e); }
    try { buildStartMenu(); } catch(e){ console.error(e); }
  }, 30);

  /* 任务栏右键 */
  taskbar.addEventListener('contextmenu', function(e){
    if(e.target.closest('.taskbtn') || e.target.closest('#startbtn')) return;
    e.preventDefault();
    showMenuAt(e.clientX, e.clientY, [
      { label: '层叠窗口', action: cascadeWins },
      { label: '横向平铺窗口', action: function(){ tileWins(false); } },
      { label: '纵向平铺窗口', action: function(){ tileWins(true); } },
      { sep: true },
      { label: '最小化所有窗口', action: minimizeAll },
      { sep: true },
      { label: '属性', action: openTaskbarProps }
    ]);
  });

  /* 桌面右键 */
  desktop.addEventListener('contextmenu', function(e){
    if(e.target.closest('.dicon') || e.target.closest('.win')) return;
    e.preventDefault();
    showMenuAt(e.clientX, e.clientY, [
      { label: '排列图标', items: [
        { label: '按名称', action: buildDesktopIcons },
        { label: '按类型', action: buildDesktopIcons },
        { label: '自动排列', action: buildDesktopIcons }
      ]},
      { label: '刷新', action: function(){ flashDesktop(); buildDesktopIcons(); } },
      { sep: true },
      { label: '粘贴', action: function(){ sndClick(); } },
      { sep: true },
      { label: '新建', items: [
        { label: '文件夹', action: newDesktopFolder },
        { label: '文本文档', action: function(){
          window.__fs.addChild('C:\\我的文档', F('新建文本文档.TXT', '0 KB', ''));
          sndClick();
        } }
      ]},
      { sep: true },
      { label: '属性', action: openProperties }
    ]);
  });

  /* 桌面空白单击取消选中 */
  desktop.addEventListener('mousedown', function(e){
    if(e.target.closest('.dicon')) return;
    var all = iconlayer.querySelectorAll('.dicon');
    for(var i = 0; i < all.length; i++) all[i].classList.remove('sel');
  });

  /* 快捷键补强 */
  document.addEventListener('keydown', function(e){
    if(e.key === 'Escape'){ closeAllMenus(); hideStart(); }
    if(e.ctrlKey && e.shiftKey && (e.key === 'Escape' || e.key === 'Esc')){ e.preventDefault(); openTaskMan(); }
    if(e.key === 'F5'){ if(ACTIVE && /资源管理器/.test(ACTIVE.title || '')){ e.preventDefault(); buildDesktopIcons(); } }
  });

  /* 首次进入时提示可听声音 */
  setTimeout(function(){
    var hint = document.getElementById('sndhint');
    if(hint) hint.style.display = 'none';
  }, 9000);
})();
/* ---------- 调试入口（供自动化测试与命令行调用） ---------- */
(function(){
  window.__ui = {
    notepad: openNotepad, calc: openCalc, paint: openPaint, charmap: openCharMap,
    clock: openClock, calendar: openCalendar, explorer: openExplorer, recycle: openRecycle,
    find: openFind, run: openRun, freecell: openFreeCell, media: openMedia,
    regedit: openRegedit, sysinfo: openSysInfo, taskman: openTaskMan, units: openUnits,
    api: openApiBrowser, elements: openElements, cpanel: openControlPanel,
    props: openProperties, taskbarProps: openTaskbarProps, mouse: openMouseCpl,
    keyboard: openKeyboardCpl, sound: openSoundCpl2, date: openDateCpl,
    region: openRegionCpl, fonts: openFontsCpl, access: openAccessCpl,
    addremove: openAddRemove2, system: openSystemCpl2, ie: openIE, dos: openDOS,
    outlook: openOutlook, minesweeper: openMinesweeper, solitaire: openSolitaire,
    wordpad: openWordpad, network: openNetwork, briefcase: openBriefcase,
    printers: openPrinters, scan: runScanDisk, defrag: runDefrag,
    shutdown: openShutdownDialog, help: openHelp, about: openAbout,
    screener: function(k){ window.__startScreensaver(k); },
    ss: window.__startScreensaver,
    api98: function(){ return window.API98; }
  };
})();

(function(){
  window.__ui.state = function(){
    return { wins: WINS.map(function(w){ return w.title; }), active: ACTIVE ? ACTIVE.title : null };
  };
  window.__ui.closeAll = function(){ WINS.slice().forEach(closeWindow); };
  window.__ui.active = function(){ return ACTIVE; };
  window.__ui.wins = function(){ return WINS; };
})();

/* 菜单栏置顶（原实现追加在内容之后，会掉到窗口底部） */
(function(){
  var __origAttach = attachMenuBar;
  attachMenuBar = function(rec, defs){
    var bar = __origAttach(rec, defs);
    if(bar && bar.parentNode && bar.parentNode.firstChild !== bar){
      bar.parentNode.insertBefore(bar, bar.parentNode.firstChild);
    }
    return bar;
  };
  var hint = document.getElementById('sndhint');
  if(hint) hint.style.display = 'none';
})();

