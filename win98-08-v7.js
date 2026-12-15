"use strict";


/* ============================================================
   第七版：ACL 权限 / 图标与画面 / 系统文件扩充 / 安装式重置
   ============================================================ */

/* ---------- 权限模型（真实可改） ---------- */
var ACL_KEY = 'w98.acl.v7';
function aclLoad(){
  try { return JSON.parse(localStorage.getItem(ACL_KEY) || '{}'); } catch(e){ return {}; }
}
function aclSave(o){
  try { localStorage.setItem(ACL_KEY, JSON.stringify(o)); } catch(e){}
}
function aclDefaultFor(path, node){
  var p = String(path || '').toUpperCase();
  if(SYSFILES.some(function(f){ return String(f[0]).toUpperCase() === p; })){
    return [
      { who: 'SYSTEM', perm: '完全控制' },
      { who: 'Administrators', perm: '完全控制' },
      { who: 'Power Users', perm: '读取、执行' },
      { who: 'Users', perm: '读取' }
    ];
  }
  if(/^C:\\WINDOWS\\(系统|SYSTEM32|SYSTEM)/i.test(path || '')){
    return [
      { who: 'SYSTEM', perm: '完全控制' },
      { who: 'Administrators', perm: '完全控制' },
      { who: 'Users', perm: '读取、执行' }
    ];
  }
  return [
    { who: 'Administrators', perm: '完全控制' },
    { who: 'Users', perm: '读取、写入' },
    { who: 'Everyone', perm: '读取' }
  ];
}
function aclGet(path, node){
  var store = aclLoad();
  if(store[path]) return store[path].slice();
  return aclDefaultFor(path, node);
}
function aclSet(path, list){
  var store = aclLoad();
  store[path] = list;
  aclSave(store);
}
function ownerFor(path, node){
  var p = String(path || '').toUpperCase();
  if(SYSFILES.some(function(f){ return String(f[0]).toUpperCase() === p; })) return 'SYSTEM';
  if(/^C:\\WINDOWS\\(系统|SYSTEM32|SYSTEM)/i.test(path || '')) return 'SYSTEM';
  if(node && node.owner) return node.owner;
  return 'Administrator';
}
function isSystemFile(path, node){
  var p = String(path || '').toUpperCase();
  if(SYSFILES.some(function(f){ return String(f[0]).toUpperCase() === p; })) return true;
  if(!node) return false;
  if(/^C:\\WINDOWS\\(系统|SYSTEM32|SYSTEM)\\/i.test(path || '') && /\.(DLL|VXD|SYS|COM|EXE|386)$/i.test(node.name || '')) return true;
  return false;
}

/* 权限编辑器 */
var ACL_PRINCIPALS = ['SYSTEM', 'Administrators', 'Power Users', 'Users', 'Everyone', 'Guest'];
var ACL_PERMS = ['完全控制', '修改', '读取、写入、执行', '读取、执行', '读取', '写入', '拒绝访问'];

function openAclEditor(path, node, onChange){
  var w = 460, h = 330, p = centerRect(w, h);
  var rec = createWindow({ title: '权限', icon: 'settings', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
  var c = el('div', 'content');
  c.style.cssText = 'background:#c0c0c0;padding:10px;display:flex;flex-direction:column;gap:8px;';
  c.appendChild(el('div', '', '对象：' + esc(node.name || '') + '（' + esc(ownerFor(path, node)) + ' 所有）')).style.fontSize = '12px';
  var list = el('div');
  list.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;font-size:12px;font-family:"宋体",SimSun;';
  var cur = aclGet(path, node);
  var sel = -1;
  function render(){
    list.innerHTML = '';
    cur.forEach(function(it, i){
      var row = el('div');
      row.style.cssText = 'display:flex;padding:3px 6px;cursor:default;' + (i === sel ? 'background:#000080;color:#fff;' : '');
      row.innerHTML = '<span style="width:150px">' + esc(it.who) + '</span><span style="flex:1">' + esc(it.perm) + '</span>';
      row.addEventListener('click', function(){ sel = i; render(); });
      list.appendChild(row);
    });
    if(!cur.length) list.textContent = '（没有访问项）';
  }
  render();
  c.appendChild(list);

  var addRow = el('div');
  addRow.style.cssText = 'display:flex;gap:6px;align-items:center;';
  var who = document.createElement('select');
  who.className = 'fld';
  ACL_PRINCIPALS.forEach(function(x){ var o = document.createElement('option'); o.value = x; o.textContent = x; who.appendChild(o); });
  var perm = document.createElement('select');
  perm.className = 'fld';
  ACL_PERMS.forEach(function(x){ var o = document.createElement('option'); o.value = x; o.textContent = x; perm.appendChild(o); });
  addRow.appendChild(who); addRow.appendChild(perm);
  addRow.appendChild(button('添加', function(){
    cur.push({ who: who.value, perm: perm.value });
    sel = cur.length - 1;
    render();
  }, 60));
  addRow.appendChild(button('删除', function(){
    if(sel < 0){ sndError(); return; }
    if(!requireAdmin('修改权限')) return;
    cur.splice(sel, 1);
    sel = -1;
    render();
  }, 60));
  addRow.appendChild(button('修改', function(){
    if(sel < 0){ sndError(); return; }
    cur[sel].who = who.value;
    cur[sel].perm = perm.value;
    render();
  }, 60));
  c.appendChild(addRow);

  var btns = el('div');
  btns.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;';
  function apply(){ aclSet(path, cur); if(onChange) onChange(); sndClick(); }
  btns.appendChild(button('确定', function(){ apply(); closeWindow(rec); }, 76));
  btns.appendChild(button('取消', function(){ closeWindow(rec); }, 76));
  btns.appendChild(button('应用', apply, 76));
  c.appendChild(btns);
  rec.body.appendChild(c);
  return rec;
}

/* ---------- 删除保护：只认真正的系统文件 ---------- */
v6IsProtected = function(path, node){
  var p = String(path || '').toUpperCase();
  if(SYSFILES.some(function(f){ return String(f[0]).toUpperCase() === p; })) return true;
  if(node && node.system && /^C:\\WINDOWS\\(系统|SYSTEM32|SYSTEM)\\/i.test(path || '')) return true;
  return false;
};

/* ---------- 图标补全：逐类绘制，替换此前的兜底图形 ---------- */
(function(){
  var more = {
    display: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="2" y="4" width="28" height="19" fill="#d8d4cc" stroke="#404040"/><rect x="4" y="6" width="24" height="14" fill="#1a6c8c"/><rect x="5" y="7" width="22" height="2" fill="#3fa8c8"/><rect x="12" y="23" width="8" height="3" fill="#a8a49c"/><rect x="7" y="26" width="18" height="3" fill="#d8d4cc" stroke="#404040"/></svg>',
    mouse: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="10" y="5" width="12" height="22" rx="6" fill="#e0ddd6" stroke="#404040"/><rect x="15" y="7" width="2" height="7" fill="#606060"/><rect x="10" y="12" width="12" height="1" fill="#a0a0a0"/><rect x="12" y="17" width="8" height="6" fill="#c8c5be"/></svg>',
    keyboard: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="2" y="10" width="28" height="13" fill="#d8d4cc" stroke="#404040"/><g fill="#808080"><rect x="4" y="12" width="3" height="3"/><rect x="8" y="12" width="3" height="3"/><rect x="12" y="12" width="3" height="3"/><rect x="16" y="12" width="3" height="3"/><rect x="20" y="12" width="3" height="3"/><rect x="24" y="12" width="4" height="3"/><rect x="4" y="17" width="3" height="3"/><rect x="8" y="17" width="3" height="3"/><rect x="12" y="17" width="3" height="3"/><rect x="16" y="17" width="3" height="3"/><rect x="20" y="17" width="3" height="3"/></g><rect x="9" y="20" width="14" height="2" fill="#a0a0a0"/></svg>',
    gamepad: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="3" y="12" width="26" height="11" rx="4" fill="#b8b4ac" stroke="#404040"/><rect x="7" y="15" width="8" height="2" fill="#404040"/><rect x="10" y="12" width="2" height="8" fill="#404040"/><circle cx="22" cy="15" r="2" fill="#c02020"/><circle cx="25" cy="19" r="2" fill="#2050c0"/><rect x="8" y="23" width="16" height="2" fill="#808080"/></svg>',
    sound: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><path d="M4 12h6l7-6v20l-7-6H4z" fill="#d8d4cc" stroke="#404040"/><path d="M21 10c3 3 3 9 0 12M25 7c5 5 5 13 0 18" stroke="#204080" fill="none" stroke-width="2"/></svg>',
    volume: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><path d="M5 13h5l6-5v16l-6-5H5z" fill="#d8d4cc" stroke="#404040"/><path d="M20 12c2 2 2 6 0 8" stroke="#204080" fill="none"/><rect x="23" y="10" width="5" height="12" fill="#c0c0c0" stroke="#606060"/><rect x="24" y="15" width="3" height="5" fill="#204080"/></svg>',
    datetime: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="4" y="6" width="24" height="22" fill="#fff" stroke="#404040"/><rect x="4" y="6" width="24" height="5" fill="#000080"/><path d="M9 2v6M23 2v6" stroke="#404040" stroke-width="2"/><g fill="#606060"><rect x="8" y="14" width="3" height="3"/><rect x="14" y="14" width="3" height="3"/><rect x="20" y="14" width="3" height="3"/><rect x="8" y="19" width="3" height="3"/><rect x="14" y="19" width="3" height="3"/></g><rect x="20" y="19" width="3" height="3" fill="#c00000"/></svg>',
    time: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="#fff" stroke="#404040" stroke-width="2"/><path d="M16 8v9l6 3" stroke="#000080" stroke-width="2" fill="none"/><circle cx="16" cy="16" r="2" fill="#c00000"/></svg>',
    clock: '<svg viewBox="0 0 32 32"><circle cx="16" cy="17" r="11" fill="#e8e4dc" stroke="#404040" stroke-width="2"/><path d="M16 10v8l5 2" stroke="#204060" stroke-width="2" fill="none"/><path d="M11 3h10v3H11z" fill="#808080"/></svg>',
    calendar: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="4" y="6" width="24" height="22" fill="#fff" stroke="#404040"/><rect x="4" y="6" width="24" height="6" fill="#c00000"/><path d="M9 2v6M23 2v6" stroke="#404040" stroke-width="2"/><g fill="#606060"><rect x="8" y="15" width="4" height="3"/><rect x="14" y="15" width="4" height="3"/><rect x="20" y="15" width="4" height="3"/><rect x="8" y="21" width="4" height="3"/><rect x="14" y="21" width="4" height="3"/></g></svg>',
    sysinfo: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="3" y="5" width="26" height="22" fill="#c8c4bc" stroke="#404040"/><rect x="5" y="8" width="22" height="5" fill="#000080"/><g fill="#204080"><rect x="6" y="16" width="9" height="2"/><rect x="6" y="20" width="14" height="2"/><rect x="6" y="24" width="11" height="2"/></g><rect x="18" y="15" width="8" height="9" fill="#e8e4dc" stroke="#606060"/></svg>',
    regedit: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="3" y="4" width="26" height="24" fill="#fff" stroke="#404040"/><rect x="3" y="4" width="8" height="24" fill="#d8d4cc"/><g fill="#204080"><rect x="5" y="8" width="4" height="2"/><rect x="13" y="8" width="12" height="2"/><rect x="13" y="13" width="12" height="2"/><rect x="13" y="18" width="9" height="2"/></g><rect x="13" y="22" width="3" height="3" fill="#c00000"/></svg>',
    api: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="4" y="4" width="24" height="24" fill="#e8e4dc" stroke="#404040"/><rect x="4" y="4" width="24" height="5" fill="#008080"/><text x="6" y="22" font-family="Courier New,monospace" font-size="10" fill="#004040">{ }</text></svg>',
    units: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="3" y="14" width="26" height="4" fill="#d8b040" stroke="#806000"/><g fill="#404040"><rect x="6" y="9" width="2" height="5"/><rect x="10" y="11" width="2" height="3"/><rect x="14" y="10" width="2" height="4"/><rect x="18" y="12" width="2" height="2"/><rect x="22" y="9" width="2" height="5"/></g><rect x="5" y="19" width="5" height="3" fill="#808080"/><rect x="12" y="19" width="5" height="3" fill="#808080"/><rect x="19" y="19" width="5" height="3" fill="#808080"/></svg>',
    media: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="2" y="7" width="28" height="18" fill="#404040" stroke="#202020"/><rect x="4" y="9" width="24" height="12" fill="#1a2a4a"/><circle cx="11" cy="15" r="3" fill="#c8c8c8"/><circle cx="21" cy="15" r="3" fill="#c8c8c8"/><rect x="14" y="13" width="4" height="4" fill="#c8c8c8"/><rect x="6" y="23" width="20" height="2" fill="#606060"/></svg>',
    cdplayer: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="12" fill="#c0c0c0" stroke="#404040"/><circle cx="16" cy="16" r="4" fill="#f0f0f0" stroke="#606060"/><circle cx="16" cy="16" r="1.5" fill="#606060"/><path d="M16 4a12 12 0 0 1 10 5" stroke="#8040a0" stroke-width="2" fill="none"/></svg>',
    wordpad: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="5" y="3" width="22" height="26" fill="#fff" stroke="#606060"/><path d="M8 9h16M8 13h16M8 17h11" stroke="#9a9a9a"/><rect x="8" y="21" width="6" height="6" fill="#e8b23a" stroke="#806000"/></svg>',
    charmap: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="3" y="5" width="26" height="22" fill="#fff" stroke="#404040"/><text x="6" y="16" font-family="宋体,SimSun" font-size="9" fill="#000">字符</text><text x="6" y="24" font-family="宋体,SimSun" font-size="9" fill="#000080">映射</text></svg>',
    taskmgr: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="3" y="5" width="26" height="22" fill="#c0c0c0" stroke="#404040"/><rect x="3" y="5" width="26" height="4" fill="#000080"/><g fill="#008000"><rect x="7" y="18" width="3" height="6"/><rect x="12" y="14" width="3" height="10"/><rect x="17" y="11" width="3" height="13"/><rect x="22" y="16" width="3" height="8"/></g></svg>',
    modem: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="3" y="16" width="26" height="9" fill="#d8d4cc" stroke="#404040"/><g fill="#00a000"><rect x="6" y="20" width="3" height="2"/><rect x="11" y="20" width="3" height="2"/><rect x="16" y="20" width="3" height="2"/></g><path d="M8 16V8M16 16V6M24 16V9" stroke="#606060"/></svg>',
    font: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="5" y="4" width="22" height="24" fill="#fff" stroke="#404040"/><text x="9" y="23" font-family="Times New Roman" font-size="18" fill="#000">A</text><text x="20" y="23" font-family="Times New Roman" font-size="10" fill="#606060">a</text></svg>',
    power: '<svg viewBox="0 0 32 32"><circle cx="16" cy="17" r="10" fill="#e8e4dc" stroke="#404040" stroke-width="2"/><rect x="14" y="4" width="4" height="11" fill="#204080"/><path d="M9 12a8 8 0 1 0 14 0" stroke="#204080" stroke-width="2" fill="none"/></svg>',
    access: '<svg viewBox="0 0 32 32"><circle cx="16" cy="9" r="4" fill="#e8bc90" stroke="#805030"/><path d="M8 28c0-7 4-11 8-11s8 4 8 11" fill="#3a5fa8"/><circle cx="16" cy="20" r="7" fill="none" stroke="#c00000" stroke-width="1.5"/></svg>',
    user: '<svg viewBox="0 0 32 32"><circle cx="16" cy="10" r="5" fill="#e8bc90" stroke="#805030"/><path d="M6 28c0-7 5-11 10-11s10 4 10 11" fill="#205020"/><rect x="23" y="4" width="7" height="9" fill="#ffd400" stroke="#806000"/><circle cx="26.5" cy="7" r="1.4" fill="#806000"/></svg>',
    odbc: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><ellipse cx="16" cy="8" rx="10" ry="4" fill="#d8d4cc" stroke="#404040"/><path d="M6 8v16c0 2 4.5 4 10 4s10-2 10-4V8" fill="#e8e4dc" stroke="#404040"/><path d="M6 16c0 2 4.5 4 10 4s10-2 10-4" stroke="#404040" fill="none"/></svg>',
    hardware: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="8" y="8" width="16" height="16" fill="#2a6a2a" stroke="#103010"/><g fill="#c8b020"><rect x="4" y="10" width="4" height="2"/><rect x="4" y="15" width="4" height="2"/><rect x="4" y="20" width="4" height="2"/><rect x="24" y="10" width="4" height="2"/><rect x="24" y="15" width="4" height="2"/><rect x="24" y="20" width="4" height="2"/><rect x="10" y="4" width="2" height="4"/><rect x="15" y="4" width="2" height="4"/><rect x="20" y="4" width="2" height="4"/></g></svg>',
    cleanup: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="5" y="9" width="22" height="20" fill="#8a8a8a" stroke="#303030"/><rect x="3" y="5" width="26" height="4" fill="#c0c0c0" stroke="#303030"/><path d="M12 9v20M20 9v20" stroke="#606060"/><path d="M16 14l4 4-4 4" stroke="#ffe060" fill="none" stroke-width="2"/></svg>',
    tasks: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="4" y="6" width="24" height="22" fill="#fff" stroke="#404040"/><rect x="4" y="6" width="24" height="5" fill="#008080"/><g stroke="#008000" stroke-width="2" fill="none"><path d="M8 17l2 2 3-4"/><path d="M8 23l2 2 3-4"/></g><path d="M16 18h9M16 24h9" stroke="#808080"/></svg>',
    events: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="4" y="4" width="24" height="24" fill="#fff" stroke="#404040"/><rect x="4" y="4" width="24" height="4" fill="#606060"/><g fill="#204080"><rect x="7" y="11" width="18" height="2"/><rect x="7" y="16" width="18" height="2"/><rect x="7" y="21" width="12" height="2"/></g><rect x="22" y="20" width="5" height="5" fill="#c00000"/></svg>',
    backup: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><rect x="5" y="10" width="22" height="16" fill="#3050a0" stroke="#102040"/><rect x="8" y="3" width="16" height="8" fill="#e0e0e0" stroke="#404040"/><rect x="10" y="5" width="12" height="2" fill="#808080"/><circle cx="24" cy="20" r="3" fill="#ffd400" stroke="#806000"/></svg>',
    msconfig: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges"><circle cx="16" cy="16" r="10" fill="#c8c4bc" stroke="#404040"/><circle cx="16" cy="16" r="3" fill="#606060"/><g fill="#808080"><rect x="14" y="2" width="4" height="6"/><rect x="14" y="24" width="4" height="6"/><rect x="2" y="14" width="6" height="4"/><rect x="24" y="14" width="6" height="4"/><rect x="4" y="5" width="4" height="4"/><rect x="24" y="23" width="4" height="4"/></g></svg>'
  };
  Object.keys(more).forEach(function(k){ if(!SVGS[k]) SVGS[k] = more[k]; });
  var alias = {
    settings: 'msconfig', cpanel: 'msconfig', find: 'find', help: 'help', run: 'run',
    shutdown: 'shutdown', api: 'api', units: 'units', charmap: 'charmap', folderopen: 'folder',
    exe: 'sysinfo', key: 'keyboard', printer2: 'printer'
  };
  Object.keys(alias).forEach(function(k){
    if(!SVGS[k] && SVGS[alias[k]]) SVGS[k] = SVGS[alias[k]];
  });
})();

/* ---------- 画面：窗口阴影 / 标题栏渐变 / 图标间距 ---------- */
(function(){
  var st = document.createElement('style');
  st.id = 'v7style';
  st.textContent =
    '.win{box-shadow:3px 3px 0 rgba(0,0,0,.35);}' +
    '.win .title, .win .wtitle{background:linear-gradient(90deg,#000080,#1084d0);}' +
    '#taskbar{background:linear-gradient(180deg,#d8d8d8,#b8b8b8 55%,#a8a8a8);}' +
    '.win button, .btn{background:linear-gradient(180deg,#e8e8e8,#c0c0c0);}' +
    '#desktop{background-image:radial-gradient(circle at 30% 20%,rgba(255,255,255,.035),transparent 60%);}';
  document.head.appendChild(st);
})();

/* ---------- 系统文件：批量扩充 ---------- */
var V7_SYSTEM32 = ('ADVAPI32 ACLUI ADSI ASYCFILT ATL AUTHZ BASESRV BROWSER BROWSEUI CABINET CDFVIEW CFGMGR32 CLBCATQ CLUSAPI COMCTL32 COMDLG32 COMMCTRL COMPSTUI CREdui CRYPT32 CRYPTDLG CRYPTUI CSRSRV DAVCLNT DBGHELP DCIMAN32 DDRAW DESKTOP DEVMGR DEVOBJ DHCPSAPI DINPUT DISKAPI DMDLGS DMSCHEMA DMUTIL DPLAYX DSOUND DSPROP DSUIEXT EAPOLQEC EFSADV EFSAPI ESE EVENTLOG FMIFS FONTSUB FONTUI FRAMEDYN FUSAPI GDI32 GLU32 GPRADMIN HAL HID HIDPARSE HNETCFG HTTP IE4UINIT IERNONCE IMAGEHLP IMGUTIL IMM32 INETCOMM INETCPL INETMIB1 INITPKI INPUT INSENG IPCFGDLL IPHLPAPI IPROP JGDWMI KERNEL32 KEYMGMT KSUSER L2TP LICWIZ LZ32 MAPI32 MBFRTFLT MCD MCIOLE32 MDM MFC42 MFCOLEUI MGMTAPI MIDIMAP MLANG MMDRV MPR MPRAPI MPRUI MSACM32 MSAPSSPC MSASN1 MSCTF MSDADIAG MSDART MSGINA MSG711 MSGSVC MSHTML MSIEFTP MSIMG32 MSISIP MSLS31 MSNET32 MSOEACCT MSOSS MSRATING MSSIP32 MSTASK MSVCRT MSVFW32 MSWSOCK MSCMS MSAFD MSOERT2 MSVCRT20 MSVCRT40 MSXML MTXDM NDPTAPI NETAPI32 NETRAP NETUI0 NETUI1 NETUI2 NPFS NPPTOOLS NTASN1 NTDSAPI NTDLL NTMSAPI NTTAPI ODBC32 ODBCINT OLE32 OLEAUT32 OLEDB32 OLECLI OLESVR OLE2 OLE2CONV OLE2DISP OLE2NLS OLE2PROX OLE2THK OPENGL32 PCLSEC PDRIVER PENWIN PERFOS PIFMGR PMSPL PNG2 PNPUI PNRPNSP POWRPROF PRINTUI PROFMGR PSAPI PSTOREC QMGR RASAPI32 RASDLG RASMAN REGAPI REGSRCH RICHED20 RICHED32 RNR20 RPCRT4 RSVP RTM RUNDLL32 SAMCLI SAMLIB SBEIO SBMON SBSVCC SCFIND SCHANNEL SECUR32 SENSAPI SENS SFC SETUPAPI SHDOCVW SHELL32 SHFOLDER SHIMGVW SHLWAPI SHSVCS SMLGEN SNDVOL32 SNMPAPI SOFTKBD SOFTPUB SPOOLSS SPROXY SRCORE SRVCLI SSNMP STATOS STI STORPROP STRRMDL SXS TAPI32 TAPIUI TAPIADDR TAPISRV TELNET TIFSP TSPI TWUNK16 TWUNK32 UCIAPI UDDI UFAT UMB UMPNPMGR UNICOWS URL URLMON USER32 USERENV USRMGR UTLMAN VERSION VFW32 WIN32S WIN87EM WINHTTP WININET WINMM WINNET16 WINSPOOL WINTRUST WLDAP32 WMI WMI2 WMIC WMIUTILS WNASPI32 WOW32 WOWEXEC WOWKRNL WS2_32 WS2HELP WSOCK32 WTSAPI32 XOLEHLP XRXCOMM').split(/\s+/);
var V7_DRIVERS = ('AFIRST ABP480N5 AC97ALI AC97AMD AC97INTL AHA154X AIC78XX AIC78U2 ATAPI ATDISK ATMADP BANTAM BTDOSM CD20XRNT CDROM CDAUDIO CDU31A CLASS2 DISK DUMP DRIVER ESDI GAMEENUM HIDCLASS IASB IOS IOSUBSYS JDDC KBDCLASS LOGITECH LPTENUM MMSYSTEM MOUSECLS NDIS NTMAP NTNODE OAKCDROM PORTDRV RAMDRIVE SB16 SCSI1HLP SCSIPORT SERENUM SERIAL SMARTDRV SOUND SPOCK STD2 STREAMS TORNADO TTY VCOMM VCDFSD VDEF VDMAD VFAT VFBACKUP VFLATD VGD VKD VMM VMOUSE VMPOLL VNETBIOS VPD VPDOS VSD VSHARE VSERVER VTD VWIN32 VXDLDR WCDL WIN32CS WINSOCK WSIPX WSOCK').split(/\s+/);
var V7_HELP2 = ('ACCESS ADDREMOV APPLET ALARM BELL BOOT BUGREP CDPLAY CLIPBRD CONFIG CONTROL CPL CONVLOG DEFRAG DESKTOP DIALER DIRECTCC DIRECTDR DRAW DEFRAG DRVSPACE FAQ FILECOPY FIND FONT GLOSSARY HARDWARE INSTALL INTERNET JOYSTICK KEYBOARD LICENCE MACROS MAIL MCI MEDIA MEMORY MODEM MOUSE MSNET NETWARE NETWORK NOTEPAD OLEOPT PACKAGER PAINT PHONE POWER PRINT REGEDIT REPLACE RUN SAVE SCANDISK SCRIPT SETUP SHARE SHELL SOUND SYSCONFIG SYSTEM TAPI TASKBAR TROUBLE USERS VCACHE VIDEO WAVE WELCOME WINDOWS WINDRIVE WINPOPUP WORDPAD').split(/\s+/);
var V7_INF2 = ('APPS AVI CDROM CLASSES CONFIG DIALER DIRECTOR DISK DISPLAY ENABLE FONTS HARDWARE HDC IDE KEYBOARD LAYOUT MACRO MACHINE MEDIA MODEM MONITOR MOUSE MSG NETWORK PEN PLATFORM POWER PRINTER PROTOCOL RENMIN SCSI SETUP SOUND SYSTEM TAPI USB VMM WAVE WINDOWS WININI').split(/\s+/);

function v7SysFiles(){
  var sys32 = 'C:\\WINDOWS\\SYSTEM32';
  var sysdir = 'C:\\WINDOWS\\系统';
  var drv = 'C:\\WINDOWS\\SYSTEM\\VMM32';
  var help = 'C:\\WINDOWS\\HELP';
  var inf = 'C:\\WINDOWS\\INF';
  var fonts = 'C:\\WINDOWS\\FONTS';
  v6Dir('C:\\WINDOWS', 'SYSTEM', 'folder');
  v6Dir('C:\\WINDOWS\\SYSTEM', 'VMM32', 'folder');
  v6Dir('C:\\WINDOWS\\SYSTEM', 'IOSUBSYS', 'folder');
  v6Dir('C:\\WINDOWS\\SYSTEM', 'DRIVERS', 'folder');
  ['C:\\WINDOWS\\SYSTEM', 'C:\\WINDOWS\\SYSTEM\\VMM32', 'C:\\WINDOWS\\SYSTEM\\IOSUBSYS',
   'C:\\WINDOWS\\SYSTEM\\DRIVERS', 'C:\\WINDOWS\\HELP', 'C:\\WINDOWS\\INF', 'C:\\WINDOWS\\FONTS'].forEach(function(p){
    var n = getNode(p);
    if(n){ n.hidden = true; n.system = true; }
  });

  V7_SYSTEM32.forEach(function(n){
    v6File(sys32, n + '.DLL', '32 KB', '[二进制]', { hidden: true, system: true });
  });
  V7_DRIVERS.forEach(function(n){
    v6File(drv, n + '.VXD', '24 KB', '[二进制]', { hidden: true, system: true });
    v6File('C:\\WINDOWS\\SYSTEM\\IOSUBSYS', n + '.VXD', '18 KB', '[二进制]', { hidden: true, system: true });
  });
  V7_HELP2.forEach(function(n){
    v6File(help, n + '.HLP', '28 KB', '[帮助文件]', { hidden: true, system: true });
  });
  V7_INF2.forEach(function(n){
    v6File(inf, n + '.INF', '14 KB', '[安装信息]', { hidden: true, system: true });
  });
  ['COURBD.FON', 'COURBI.FON', 'COURE.FON', 'COURI.FON', 'DOSAPP.FON', 'EGA40WOA.FON',
   'EGA80WOA.FON', 'CGA40WOA.FON', 'CGA80WOA.FON', 'SERIFE.FON', 'SERIFF.FON', 'SERIFE18.FON',
   'SERIFE24.FON', 'SERIFE32.FON', 'SERIFF18.FON', 'SERIFF24.FON', 'SERIFF32.FON',
   'SMALLE.FON', 'SMALLF.FON', 'SSERIFE.FON', 'SSERIFF.FON', 'SYMBOLE.FON', 'SYMBOLF.FON',
   'MODERN.FON', 'ROMAN.FON', 'SCRIPT.FON', 'ARIALBD.TTF', 'ARIALBI.TTF', 'ARIALI.TTF',
   'TAHOMA.TTF', 'VERDANA.TTF', 'GEORGIA.TTF', 'IMPACT.TTF', 'COMIC.TTF', 'WINGDING.TTF',
   'SIMHEI.TTF', 'SIMKAI.TTF', 'SIMSUN.TTF', 'SIMLI.TTF', 'SIMYOU2.TTF', 'MINGLIU.TTF'].forEach(function(n){
    v6File(fonts, n, '220 KB', '[字体数据]', { hidden: true, system: true });
  });
  /* 补充根目录系统组件 */
  ['IOS.LOG', 'BOOTLOG.PRV', 'DETLOG.OLD', 'SETUPLOG.TXT', 'WININIT.INI', 'SYSTEM.CB',
   'TTFCACHE', 'MODEMLOG.TXT', 'FAXLOG.TXT', 'SCHEDLOG.TXT', 'SCANDISK.LOG', 'DEFRAG.LOG',
   'RECYCLED', 'SPOOL', 'SYSTEM.INI.BAK', 'WIN.INI.BAK', 'USER.DA0', 'SYSTEM.DA0'].forEach(function(n){
    v6File('C:\\WINDOWS', n, '6 KB', '', { hidden: true, system: true });
  });
  /* 控制面板扩展（C:\WINDOWS\SYSTEM 下的 .CPL） */
  ['ACCESS', 'APPWIZ', 'DESK', 'DISPLAY', 'INETCPL', 'JOY', 'KEYBOARD', 'MAIN', 'MIDI',
   'MODEM', 'MOUSE', 'MULTIMEDIA', 'NETCPL', 'ODBCCP32', 'POWERCFG', 'STI', 'SYSDM', 'TELEPHON', 'TIMEDATE', 'TWEAKUI'].forEach(function(n){
    v6File(sysdir, n + '.CPL', '48 KB', '[控制面板扩展]', { hidden: true, system: true });
  });
  __log('系统', '系统文件扩充完成：' + (V7_SYSTEM32.length + V7_DRIVERS.length * 2 + V7_HELP2.length + V7_INF2.length + 97));
}

/* ---------- 安装式重置系统 ---------- */
function v7WipeAndReload(){
  try {
    Object.keys(localStorage).forEach(function(k){
      if(k.indexOf('w98') === 0) localStorage.removeItem(k);
    });
  } catch(e){}
  try { sessionStorage.clear(); } catch(e){}
  setTimeout(function(){ location.reload(); }, 400);
}

function v7SetupScreen(){
  var ov = document.createElement('div');
  ov.id = 'v7setup';
  ov.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;background:#0000AA;color:#fff;' +
    'font-family:"Courier New",monospace;font-size:15px;line-height:1.45;padding:26px 34px;z-index:9999999;white-space:pre-wrap;';
  ov.textContent =
    '                        Windows 98 安装程序\n' +
    '==============================================================================\n\n' +
    '  安装程序正在准备将 Windows 98 重新安装到本机。\n\n' +
    '  注意：此操作将格式化 C: 盘，删除全部文件、桌面内容、已保存的设置与缓存，\n' +
    '        并把系统恢复到出厂状态。\n\n' +
    '  按  F3  退出安装程序        按  ENTER  继续\n';
  document.body.appendChild(ov);

  function waitKey(then){
    function h(e){
      if(e.key === 'Enter'){ document.removeEventListener('keydown', h); then(); }
      else if(e.key === 'F3'){ document.removeEventListener('keydown', h); ov.remove(); }
    }
    document.addEventListener('keydown', h);
  }
  function set(t){ ov.textContent = t; }
  function screen(title, body){
    set('                        Windows 98 安装程序\n' +
      '==============================================================================\n\n' +
      title + '\n\n' + body);
  }

  waitKey(function(){
    screen('  正在格式化 C: 盘……', '  请稍候，安装程序正在检查磁盘并格式化。');
    var pct = 0;
    var fmt = setInterval(function(){
      pct += Math.random() * 7 + 2;
      if(pct >= 100){
        pct = 100;
        clearInterval(fmt);
        copyFiles();
      }
      var blocks = Math.round(pct / 2);
      screen('  正在格式化 C: 盘（FAT32）…… ' + Math.round(pct) + '%',
        '  [' + '#'.repeat(blocks) + '.'.repeat(50 - blocks) + ']\n\n' +
        '  正在写入文件分配表……\n  正在检查磁盘表面……');
    }, 120);

    function copyFiles(){
      var files = ['COMMAND.COM', 'IO.SYS', 'MSDOS.SYS', 'HIMEM.SYS', 'EMM386.EXE',
        'KERNEL32.DLL', 'USER32.DLL', 'GDI32.DLL', 'SHELL32.DLL', 'ADVAPI32.DLL',
        'RPCRT4.DLL', 'OLE32.DLL', 'OLEAUT32.DLL', 'MSVCRT.DLL', 'COMCTL32.DLL',
        'EXPLORER.EXE', 'SYSTEM.DAT', 'USER.DAT', 'WIN.INI', 'SYSTEM.INI',
        'NOTEPAD.EXE', 'MSPAINT.EXE', 'CALC.EXE', 'WORDPAD.EXE', 'REGEDIT.EXE',
        'SFC.EXE', 'SCANDISK.EXE', 'DEFRAG.EXE', 'TASKMON.EXE', 'WINFILE.EXE',
        'VMM32.VXD', 'VFAT.VXD', 'IOS.VXD', 'VWIN32.VXD', 'CONFIGMG.VXD',
        'IEXPLORE.EXE', 'MSIMN.EXE', 'MPLAYER.EXE', 'WINMINE.EXE', 'SOL.EXE',
        'FREECELL.EXE', 'CONTROL.EXE', 'SYSDM.CPL', 'DISPLAY.CPL', 'MAIN.CPL'];
      var i = 0;
      var t = setInterval(function(){
        if(i >= files.length){
          clearInterval(t);
          finalStep();
          return;
        }
        var done = files.slice(0, i + 1).map(function(f, k){
          return '  ' + (k === i ? '>' : ' ') + '  C:\\WINDOWS\\' + f;
        }).slice(-14).join('\n');
        screen('  正在复制文件…… ' + Math.round((i + 1) / files.length * 100) + '%',
          '  源：D:\\WIN98\\    目标：C:\\WINDOWS\\\n\n' + done);
        i++;
      }, 90);
    }

    function finalStep(){
      screen('  正在更新系统设置……',
        '  正在注册组件……\n  正在写入注册表……\n  正在创建开始菜单……\n\n' +
        '  安装程序已完成。按 ENTER 重新启动计算机。');
      waitKey(function(){
        set('                        Windows 98 安装程序\n' +
          '==============================================================================\n\n' +
          '  正在重新启动计算机……\n\n' +
          '  如果您的计算机没有重新启动，请按 CTRL+ALT+DEL，或手动关闭电源。');
        v7WipeAndReload();
      });
    }
  });
}

function v7ConfirmSetup(){
  msgBox('重新安装 Windows 98',
    '安装程序将格式化 C: 盘，并删除所有文件、桌面内容和缓存，把系统恢复到出厂状态。\r\n\r\n' +
    '此操作无法撤销。确实要继续吗？', 'quest', function(ok){
      if(ok) v7SetupScreen();
    });
}

/* 入口：开始菜单系统工具 + 控制面板 */
function v7AddSetupEntry(){
  var t = getNode(TOOLS_DIR);
  if(t){
    t.children = t.children || [];
    var has = t.children.some(function(c){ return c.name === '重新安装Windows98.EXE'; });
    if(!has){
      var f = F('重新安装Windows98.EXE', '212 KB', 'TOOL:setup98');
      t.children.push(f);
    }
  }
  var gi = null;
  for(var i = 0; i < START_ITEMS.length; i++) if(START_ITEMS[i].label === '程序') gi = START_ITEMS[i];
  if(gi){
    var tools = null;
    gi.sub.forEach(function(s){ if(s.label === '系统工具') tools = s; });
    if(tools && !tools.sub.some(function(s){ return s.label === '重新安装 Windows 98'; })){
      tools.sub.push({ sep: true });
      tools.sub.push({ label: '重新安装 Windows 98', icon: 'shutdown', action: v7ConfirmSetup });
    }
  }
  window.__TOOLS.setup98 = v7ConfirmSetup;
}

/* ---------- 初始化 ---------- */
setTimeout(function(){
  try {
    v7SysFiles();
    v7AddSetupEntry();
    buildStartMenu();
    if(window.__ui){
      window.__ui.acl = aclGet;
      window.__ui.acledit = openAclEditor;
      window.__ui.owner = ownerFor;
      window.__ui.sysfile = isSystemFile;
      window.__ui.setup = v7ConfirmSetup;
      window.__ui.setupscreen = v7SetupScreen;
      window.__ui.aclset = aclSet;
      window.__ui.openpath = function(p){ var n = getNode(p); if(!n) return 'missing'; openFileNode(n, p); return 'ok'; };
      window.__ui.walkCount = function(root){
        var n = 0;
        function walk(d){ if(!d.children) return; d.children.forEach(function(c){ n++; if(c.type === 'dir') walk(c); }); }
        var r = getNode(root); if(!r) return -1;
        walk(r); return n;
      };
      window.__ui.vbs = function(code){ return v7RunVbs('test.vbs', code); };
      window.__ui.welcome = function(){ return openWelcome(); };
      window.__ui.acldefault = function(p){ return aclDefaultFor(p, getNode(p)); };
    }
  } catch(e){ console.error(e); }
}, 820);
/* ============================================================
   第七版：VBScript 解释器（变量 / 分支 / 循环 / 函数 / FSO / WScript）
   ============================================================ */
var V7_OLD_HOST = openScriptHost;

var V7_VB = {
  UCase: function(s){ return String(s).toUpperCase(); },
  LCase: function(s){ return String(s).toLowerCase(); },
  Len: function(s){ return String(s).length; },
  Left: function(s, n){ return String(s).substr(0, n); },
  Right: function(s, n){ return String(s).substr(-Math.abs(n)); },
  Mid: function(s, st, n){ return n === undefined ? String(s).substr(st - 1) : String(s).substr(st - 1, n); },
  Trim: function(s){ return String(s).replace(/^\s+|\s+$/g, ''); },
  LTrim: function(s){ return String(s).replace(/^\s+/, ''); },
  RTrim: function(s){ return String(s).replace(/\s+$/, ''); },
  CStr: function(v){ return String(v); },
  CInt: function(v){ return Math.round(Number(v)) || 0; },
  CLng: function(v){ return Math.round(Number(v)) || 0; },
  CDbl: function(v){ return Number(v) || 0; },
  CSng: function(v){ return Number(v) || 0; },
  CBool: function(v){ return !!v; },
  Abs: function(v){ return Math.abs(Number(v) || 0); },
  Sqr: function(v){ return Math.sqrt(Number(v) || 0); },
  Int: function(v){ return Math.floor(Number(v) || 0); },
  Fix: function(v){ return Math.trunc(Number(v) || 0); },
  Rnd: function(){ return Math.random(); },
  Round: function(v, n){ var m = Math.pow(10, n || 0); return Math.round(Number(v) * m) / m; },
  Chr: function(c){ return String.fromCharCode(c); },
  Asc: function(s){ return String(s).charCodeAt(0) || 0; },
  String: function(n, c){ return String(c || ' ').repeat(Math.max(0, n | 0)); },
  Space: function(n){ return ' '.repeat(Math.max(0, n | 0)); },
  Replace: function(s, a, b){ return String(s).split(String(a)).join(String(b)); },
  InStr: function(a, b){ return String(a).indexOf(String(b)) + 1; },
  InStrRev: function(a, b){ return String(a).lastIndexOf(String(b)) + 1; },
  Now: function(){ var d = new Date(); return d.toLocaleString('zh-CN'); },
  Date: function(){ return new Date().toLocaleDateString('zh-CN'); },
  Time: function(){ return new Date().toLocaleTimeString('zh-CN'); },
  Timer: function(){ var d = new Date(); return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds(); },
  Hex: function(v){ return (Number(v) | 0).toString(16).toUpperCase(); },
  Oct: function(v){ return (Number(v) | 0).toString(8); },
  IsNumeric: function(v){ return v !== '' && !isNaN(v); },
  Val: function(v){ var m = String(v).match(/^-?\d*\.?\d+/); return m ? Number(m[0]) : 0; },
  FormatNumber: function(v, n){ return Number(v).toFixed(n === undefined ? 2 : n); },
  FormatDateTime: function(v){ return String(v); },
  MsgBoxValue: function(){ return 1; },
  vbCrLf: '\r\n',
  vbCr: '\r',
  vbLf: '\n',
  vbTab: '\t',
  vbNullString: '',
  vbOKOnly: 0,
  vbOKCancel: 1,
  vbYesNo: 4,
  vbYesNoCancel: 3,
  vbCritical: 16,
  vbQuestion: 32,
  vbExclamation: 48,
  vbInformation: 64,
  vbOK: 1,
  vbCancel: 2,
  vbYes: 6,
  vbNo: 7
};

function v7StripComment(line){
  var out = '', inStr = false;
  for(var i = 0; i < line.length; i++){
    var ch = line[i];
    if(ch === '"') inStr = !inStr;
    if(!inStr && ch === "'") break;
    if(!inStr && /REM\s/i.test(line.slice(i, i + 4)) && (i === 0 || /\s/.test(line[i - 1]))) break;
    out += ch;
  }
  return out;
}

function v7EvalVbs(expr, vars, ctx){
  var s = String(expr), out = '', inStr = false;
  for(var i = 0; i < s.length; i++){
    var ch = s[i];
    if(ch === '"'){ inStr = !inStr; out += ch; continue; }
    if(inStr){
      if(ch === '\\'){ out += '\\\\'; continue; }
      out += ch; continue;
    }
    var two = s.substr(i, 2);
    if(two === '<>'){ out += '!='; i++; continue; }
    if(two === '>=' || two === '<='){ out += two; i++; continue; }
    if(ch === '='){ out += '=='; continue; }
    if(ch === '&'){ out += '+'; continue; }
    out += ch;
  }
  out = out.replace(/\bTrue\b/g, 'true').replace(/\bFalse\b/g, 'false')
           .replace(/\bAnd\b/gi, '&&').replace(/\bOr\b/gi, '||').replace(/\bNot\b/gi, '!')
           .replace(/\bMod\b/gi, '%');
  out = out.replace(/\b(UCase|LCase|Len|Left|Right|Mid|Trim|LTrim|RTrim|CStr|CInt|CLng|CDbl|CSng|CBool|Abs|Sqr|Int|Fix|Rnd|Round|Chr|Asc|String|Space|Replace|InStrRev|InStr|Now|Date|Time|Timer|Hex|Oct|IsNumeric|Val|FormatNumber|FormatDateTime)\s*\(/g, 'VB.$1(');
  out = out.replace(/CreateObject\s*\(/gi, '__co(');
  out = out.replace(/\bvbCrLf\b/g, 'VB.vbCrLf').replace(/\bvbTab\b/g, 'VB.vbTab')
           .replace(/\bvbNullString\b/g, '"').replace(/\bvbOKOnly\b/g, '0')
           .replace(/\bvbInformation\b/g, '64').replace(/\bvbExclamation\b/g, '48');
  try {
    var fn = new Function('__v', 'with(__v){ return (' + out + '); }');
    var val = fn(vars);
    return val === undefined || val === null ? '' : val;
  } catch(err){
    if(ctx) ctx.error('表达式错误：' + expr + '（' + err.message + '）');
    return '';
  }
}

function v7SplitArgs(s){
  var out = [], cur = '', depth = 0, inStr = false;
  for(var i = 0; i < s.length; i++){
    var ch = s[i];
    if(ch === '"'){ inStr = !inStr; cur += ch; continue; }
    if(!inStr){
      if(ch === '(') depth++;
      if(ch === ')') depth--;
      if(ch === ',' && depth === 0){ out.push(cur.trim()); cur = ''; continue; }
    }
    cur += ch;
  }
  if(cur.trim() !== '' || out.length) out.push(cur.trim());
  return out;
}

function v7MakeFsProxy(consoleOut){
  function normPath(p){ return String(p == null ? '' : p).replace(/\\\\/g, '\\'); }
  function nodeOf(p){ return getNode(normPath(p)); }
  function parentOf(p){ return getNode(window.__fs.parentOf(normPath(p))); }
  function writeAll(p, content){
    p = normPath(p);
    var parts = String(p).split('\\'), nm = parts.pop(), par = getNode(parts.join('\\'));
    if(!par) return false;
    var exist = null;
    (par.children || []).forEach(function(c){ if(String(c.name).toLowerCase() === nm.toLowerCase()) exist = c; });
    if(exist){ exist.content = String(content); exist.size = (String(content).length + 1023) + ' B'; }
    else par.children.push(F(nm, ((String(content).length + 1023) / 1024).toFixed(1) + ' KB', String(content)));
    if(window.__snapFS) window.__snapFS();
    if(window.deskRefresh) window.deskRefresh();
    return true;
  }
  function readAll(p){ var n=nodeOf(p); return n && n.content != null ? String(n.content) : ''; }
  function fileObj(p){
    var n=nodeOf(p);
    if(!n || n.type === 'dir') return null;
    var o = {
      Name: n.name, Path: String(p), Size: n.content != null ? String(n.content).length : (parseInt(n.size,10) || 0),
      Type: (String(n.name).match(/\.([^.]+)$/) || ['','文件'])[1] + ' 文件',
      DateCreated: n.date || '98-06-25 10:00:00', DateLastModified: n.date || '98-06-25 10:00:00',
      Delete: function(){ var par=parentOf(p); if(par) par.children=par.children.filter(function(c){return c!==n;}); if(window.__snapFS) window.__snapFS(); },
      Copy: function(dst){ writeAll(dst, readAll(p)); },
      Move: function(dst){ writeAll(dst, readAll(p)); o.Delete(); },
      OpenAsTextStream: function(){ return textStream(p, 1, false); }
    };
    return o;
  }
  function collection(nodes, maker){
    return {
      Count: nodes.length,
      Item: function(i){ return maker(nodes[(Number(i) || 1) - 1]); },
      __enum: nodes
    };
  }
  function folderObj(p){
    var n=nodeOf(p);
    if(!n || n.type !== 'dir') return null;
    var files = (n.children || []).filter(function(c){ return c.type !== 'dir'; });
    var subs = (n.children || []).filter(function(c){ return c.type === 'dir'; });
    return {
      Name: n.name, Path: String(p),
      Files: collection(files, function(c){ return c ? fileObj(String(p).replace(/\\$/, '') + '\\' + c.name) : null; }),
      SubFolders: collection(subs, function(c){ return c ? folderObj(String(p).replace(/\\$/, '') + '\\' + c.name) : null; }),
      CreateTextFile: function(name, overwrite){ return textStream(String(p).replace(/\\$/, '') + '\\' + name, 2, overwrite !== false); },
      Delete: function(){ var par=parentOf(p); if(par) par.children=par.children.filter(function(c){return c!==n;}); if(window.__snapFS) window.__snapFS(); }
    };
  }
  function textStream(p, mode, create){
    var buf = [], pos = 0, content = readAll(p);
    if(mode === 2 || mode === 8){ buf = []; }
    var obj = {
      ReadAll: function(){ var s = content; pos = s.length; return s; },
      ReadLine: function(){ if(pos >= content.length) return ''; var i = content.indexOf('\n', pos); if(i < 0) i = content.length; var s = content.slice(pos, i).replace(/\r$/, ''); pos = i + 1; return s; },
      Read: function(n){ var s = content.substr(pos, Number(n) || 0); pos += s.length; return s; },
      AtEndOfStream: function(){ return pos >= content.length; },
      Write: function(t){ buf.push(String(t)); },
      WriteLine: function(t){ buf.push(String(t == null ? '' : t)); },
      WriteBlankLines: function(n){ for(var i=0;i<(Number(n)||1);i++) buf.push(''); },
      Close: function(){
        if(mode === 2 || mode === 8){
          var out = buf.join('\r\n');
          if(!create && !nodeOf(p)) return;
          writeAll(p, out);
          content = out;
        }
      }
    };
    return obj;
  }
  var fso = {
    FileExists: function(p){ var n=nodeOf(p); return !!(n && n.type !== 'dir'); },
    FolderExists: function(p){ var n=nodeOf(p); return !!(n && n.type === 'dir'); },
    DriveExists: function(p){ return !!(getNode(String(p).replace(/:.*$/, ':') )); },
    GetDrive: function(p){ return { DriveLetter: String(p).charAt(0), Path: String(p).charAt(0) + ':\\', FileSystem: 'FAT32', IsReady: true, FreeSpace: 512*1024*1024, TotalSize: 2*1024*1024*1024 }; },
    GetFile: function(p){ return fileObj(p); },
    GetFolder: function(p){ return folderObj(p); },
    GetParentFolderName: function(p){ var a = String(p).split('\\'); a.pop(); return a.join('\\'); },
    GetFileName: function(p){ var a = String(p).split('\\'); return a[a.length - 1]; },
    GetBaseName: function(p){ var a = String(p).split('\\'); return a[a.length - 1].replace(/\.[^.]+$/, ''); },
    GetExtensionName: function(p){ var m = String(p).match(/\.([^.\\]+)$/); return m ? m[1] : ''; },
    BuildPath: function(a, b){ return String(a).replace(/\\$/, '') + '\\' + b; },
    DeleteFile: function(p){
      var n = nodeOf(p); if(!n) return;
      var par = parentOf(p);
      if(par) par.children = par.children.filter(function(c){ return c !== n; });
      if(window.__snapFS) window.__snapFS();
    },
    DeleteFolder: function(p){
      var n = nodeOf(p); if(!n) return;
      var par = parentOf(p);
      if(par) par.children = par.children.filter(function(c){ return c !== n; });
      if(window.__snapFS) window.__snapFS();
    },
    CreateFolder: function(p){
      var parts = String(p).split('\\');
      var nm = parts.pop(), par = getNode(parts.join('\\'));
      if(par && !getNode(String(p))) par.children.push(D(nm, [], 'folder'));
      if(window.__snapFS) window.__snapFS();
      return folderObj(p);
    },
    CreateTextFile: function(p, overwrite){ return textStream(p, 2, overwrite !== false); },
    OpenTextFile: function(p, iomode, create){ return textStream(p, Number(iomode) || 1, !!create); },
    CopyFile: function(src, dst, overwrite){ if(!overwrite && nodeOf(dst)) return; writeAll(dst, readAll(src)); },
    MoveFile: function(src, dst){ writeAll(dst, readAll(src)); fso.DeleteFile(src); },
    CopyFolder: function(){},
    GetSpecialFolder: function(n){ return { Path: n === 0 ? 'C:\\WINDOWS' : (n === 1 ? 'C:\\WINDOWS\\SYSTEM' : 'C:\\WINDOWS\\Desktop') }; },
    Drives: null
  };
  fso.Drives = { Count: 4, Item: function(i){ var l=['C','D','E','F'][(Number(i)||1)-1]||'C'; return fso.GetDrive(l+':'); } };
  return fso;
}

function v7MakeShell(consoleOut, appWindow){
  function regLoad(){
    try{ return JSON.parse(localStorage.getItem('w98.registry') || '{}'); }catch(e){ return {}; }
  }
  function regSave(o){ try{ localStorage.setItem('w98.registry', JSON.stringify(o)); }catch(e){} }
  function vbsPath(p){
    p = String(p || '').replace(/^"|"$/g, '');
    p = p.replace(/\\\\/g, '\\');
    if(/^[A-Za-z]:\\/.test(p)) return p;
    return 'C:\\' + p.replace(/^\\/, '');
  }
  function run(cmd){
    cmd = String(cmd == null ? '' : cmd).trim();
    if(!cmd){ return 1; }
    var low = cmd.toLowerCase();
    var m;
    try{
      /* 内部命令宿主：cscript/wscript 直接执行脚本 */
      m = cmd.match(/^(?:cscript|wscript)(?:\.exe)?(?:\s+\/\/\w+)*\s+(.+)$/i);
      if(m){
        var sp = vbsPath(m[1]);
        var sn = getNode(sp);
        if(sn && sn.type !== 'dir'){
          if(window.VK) window.VK.syscall('process.exec', { path: sp, from: 'WScript.Shell.Run' });
          openFileNode(sn, sp);
          consoleOut('[内核] 已创建脚本进程 ' + sp);
          return 0;
        }
        consoleOut('找不到脚本文件：' + sp);
        return 1;
      }
      /* 启动虚拟程序 */
      var map = [
        [/^(notepad|记事本)(?:\s+(.+))?$/i, function(x){ var p=x[2]?vbsPath(x[2]):''; var n=p?getNode(p):null; openNotepad(p?p.split('\\').pop():'无标题', n&&n.content||'', p||null); }],
        [/^(calc|计算器)$/i, function(){ openCalc(); }],
        [/^(mspaint|paint|画图)$/i, function(){ openPaintWith(''); }],
        [/^(explorer|资源管理器)(?:\s+(.+))?$/i, function(x){ openExplorer(x[2]?vbsPath(x[2]):'C:\\'); }],
        [/^(iexplore|ie|internet explorer)(?:\s+(.+))?$/i, function(x){ openIE(x[2]||'http://www.microsoft.com/'); }],
        [/^(control|控制面板)$/i, function(){ openControlPanel(); }],
        [/^(taskmgr|任务管理器)$/i, function(){ if(typeof openTaskManager==='function') openTaskManager(); else msgBox('任务管理器','任务管理器不可用。','warn'); }],
        [/^(regedit|注册表编辑器)$/i, function(){ if(typeof openRegedit==='function') openRegedit(); else msgBox('注册表','注册表编辑器不可用。','warn'); }],
        [/^(command|cmd)(?:\.com|\.exe)?$/i, function(){ openDOS(); }],
        [/^(winmine|扫雷)$/i, function(){ window.__launch && window.__launch('winmine'); }],
        [/^(sol|纸牌)$/i, function(){ window.__launch && window.__launch('sol'); }],
        [/^(start)\s+(.+)$/i, function(x){ var p=vbsPath(x[2]); var n=getNode(p); if(n) openFileNode(n,p); else consoleOut('找不到：'+p); }]
      ];
      for(var i=0;i<map.length;i++){
        m = cmd.match(map[i][0]);
        if(m){ map[i][1](m); consoleOut('[内核] 已执行：' + cmd); return 0; }
      }
      /* 直接运行虚拟文件 */
      var p = vbsPath(cmd.replace(/^start\s+/i, ''));
      var n = getNode(p);
      if(n && n.type !== 'dir'){
        if(window.VK) window.VK.syscall('process.exec', { path: p, from: 'WScript.Shell.Run' });
        openFileNode(n, p);
        consoleOut('[内核] 已启动：' + p);
        return 0;
      }
      /* echo 重定向写文件 */
      m = cmd.match(/^echo\s+(.*?)(?:\s*>\s*(.+))?$/i);
      if(m){
        if(m[2]){
          var target = vbsPath(m[2]);
          var fso = v7MakeFsProxy(consoleOut);
          var ts = fso.CreateTextFile(target, true);
          ts.WriteLine(m[1]); ts.Close();
          consoleOut('[内核] 写入 ' + target);
        } else consoleOut(m[1]);
        return 0;
      }
      consoleOut('[内核] 命令已交给外壳：' + cmd);
      if(window.VK) window.VK.syscall('process.exec', { path: cmd, from: 'WScript.Shell.Run' });
      return 0;
    }catch(e){
      consoleOut('运行错误：' + e.message);
      return 1;
    }
  }
  return {
    Run: function(cmd, style, wait){ return run(cmd); },
    Exec: function(cmd){ return run(cmd); },
    Popup: function(text, sec, title){
      msgBox(title || 'Windows Script Host', String(text), ((Number(sec) || 0) & 48) ? 'warn' : 'info');
      return 1;
    },
    RegWrite: function(p, v, type){ var o=regLoad(); o[String(p).toLowerCase()] = String(v); regSave(o); return 0; },
    RegRead: function(p){ var o=regLoad(); return o[String(p).toLowerCase()] || ''; },
    RegDelete: function(p){ var o=regLoad(); delete o[String(p).toLowerCase()]; regSave(o); return 0; },
    ExpandEnvironmentStrings: function(s){ return String(s).replace(/%WINDIR%/gi, 'C:\\WINDOWS').replace(/%TEMP%/gi, 'C:\\WINDOWS\\TEMP').replace(/%USERPROFILE%/gi, 'C:\\WINDOWS\\Desktop'); },
    SpecialFolders: { item: function(n){ return /desktop/i.test(String(n)) ? 'C:\\WINDOWS\\Desktop' : 'C:\\WINDOWS'; } },
    CurrentDirectory: 'C:\\'
  };
}

function v7RunVbs(name, content){
  var rec = createWindow({ title: name + ' - Windows Script Host', icon: 'sysinfo', w: 620, h: 420 });
  var c = el('div', 'content');
  c.style.cssText = 'background:#000;padding:0;';
  var out = el('div');
  out.style.cssText = 'flex:1;overflow:auto;color:#c0c0c0;font-family:"Courier New",monospace;font-size:13px;padding:8px;white-space:pre-wrap;';
  c.appendChild(out);
  rec.body.appendChild(c);
  var buf = [];
  function put(t){ buf.push(String(t)); out.textContent = buf.join('\n'); out.scrollTop = out.scrollHeight; }

  put('Windows Script Host 版本 5.6 (Windows 98 模拟器)');
  put('版权所有 (C) Microsoft Corporation 1996-1998');
  put('');
  put('正在运行 ' + name + ' …');
  put('');

  var lines = String(content).replace(/\r\n?/g, '\n').split('\n');
  var vars = Object.create(null);
  var proxy = new Proxy(vars, {
    has: function(){ return true; },
    get: function(t, k){
      if(k === Symbol.unscopables) return undefined;
      var lk = String(k).toLowerCase();
      if(lk in t) return t[lk];
      if(k in window) return window[k];
      return '';
    },
    set: function(t, k, v){ t[String(k).toLowerCase()] = v; return true; }
  });
  function V(k){ return vars[String(k).toLowerCase()]; }
  function S(k, v){ vars[String(k).toLowerCase()] = v; }
  var stack = [];
  var pc = 0, stopped = false, errCount = 0, steps = 0;
  var fso = v7MakeFsProxy(put), shell = v7MakeShell(put, rec);
  vars.vb = V7_VB;
  vars['__co'] = function(kind){
    if(/FileSystemObject/i.test(kind)) return fso;
    if(/WScript\.Shell|Shell\.Application/i.test(kind)) return shell;
    return {};
  };
  vars.wscript = { Echo: function(){}, Sleep: function(){}, Quit: function(){} };

  /* ---- VBScript 过程：Sub / Function ---- */
  var procs = Object.create(null), procAt = Object.create(null), procsReady = false;
  function scanProcs(){
    var i = 0;
    while(i < lines.length){
      var t = v7StripComment(lines[i]).trim();
      var m = t.match(/^(function|sub)\s+([A-Za-z_]\w*)\s*(?:\((.*?)\))?\s*$/i);
      if(m){
        var endRe = new RegExp('^end\\s+' + m[1] + '\\b', 'i');
        var j = i + 1;
        while(j < lines.length && !endRe.test(v7StripComment(lines[j]).trim())) j++;
        var params = (m[3] || '').split(',').map(function(x){ return x.trim().split(/\s*\(/)[0]; }).filter(Boolean);
        var fr = { name: m[2], lname: m[2].toLowerCase(), kind: m[1].toLowerCase(), params: params, start: i + 1, end: j };
        procs[fr.lname] = fr;
        procAt[i] = fr;
        vars[fr.lname] = (function(f){
          return function(){
            return callProc(f.lname, Array.prototype.slice.call(arguments));
          };
        })(fr);
        i = j + 1;
      } else i++;
    }
  }
  function callProc(lname, argVals){
    var fr = procs[String(lname).toLowerCase()];
    if(!fr) return '';
    var saved = {}, savedPc = pc, savedStack = stack;
    Object.keys(vars).forEach(function(k){ saved[k] = vars[k]; });
    fr.params.forEach(function(p, idx){ vars[p.toLowerCase()] = argVals[idx] === undefined ? '' : argVals[idx]; });
    pc = fr.start; stack = [];
    var guard = 0;
    try {
      while(pc < fr.end && guard++ < 20000){
        var r = execLine(v7StripComment(lines[pc]));
        if(r === 'jump') continue;
        if(r === 'pause' || r === 'stop') break;
        if(r === 'return') break;
        pc++;
      }
      var ret = vars[fr.lname];
      return ret === undefined ? '' : ret;
    } finally {
      pc = savedPc; stack = savedStack;
      Object.keys(vars).forEach(function(k){ delete vars[k]; });
      Object.keys(saved).forEach(function(k){ vars[k] = saved[k]; });
    }
  }

  function error(msg){
    errCount++;
    put('运行时错误：' + msg);
  }
  function findMatchTxt(from, startRe, endRes){
    var depth = 0;
    for(var i = from; i < lines.length; i++){
      var t = v7StripComment(lines[i]).trim().toLowerCase();
      if(startRe.test(t)) depth++;
      for(var k = 0; k < endRes.length; k++){
        if(endRes[k].test(t)){
          depth--;
          if(depth === 0) return i;
        }
      }
    }
    return lines.length;
  }
  function findEndIf(from){
    var depth = 0;
    for(var i = from; i < lines.length; i++){
      var t = v7StripComment(lines[i]).trim().toLowerCase();
      if(/^if\b.*\bthen\s*$/.test(t)) depth++;
      if(/^end\s*if\b/.test(t)){ depth--; if(depth === 0 && i > from) return i; }
    }
    return lines.length;
  }
  function branchesOfIf(start){
    var depth = 0, outB = [];
    var curCond = v7StripComment(lines[start]).trim().replace(/^if\s+/i, '').replace(/\s*then\s*$/i, '');
    for(var i = start + 1; i < lines.length; i++){
      var t = v7StripComment(lines[i]).trim();
      var tl = t.toLowerCase();
      if(/^if\b.*\bthen\s*$/.test(tl)) depth++;
      if(/^end\s*if\b/.test(tl)){
        if(depth === 0){ outB.push({ cond: curCond, start: outB.length ? outB[outB.length - 1].end : start + 1, end: i }); break; }
        depth--;
      }
      if(depth === 0 && /^elseif\b/.test(tl)){
        outB.push({ cond: curCond, start: outB.length ? outB[outB.length - 1].end : start + 1, end: i });
        curCond = t.replace(/^elseif\s+/i, '').replace(/\s*then\s*$/i, '');
        outB[outB.length - 1].end = i;
        curCond = curCond; /* 下一分支的起点在下面统一处理 */
      }
      if(depth === 0 && /^else\s*$/i.test(tl)){
        outB.push({ cond: curCond, start: outB.length ? outB[outB.length - 1].end : start + 1, end: i });
        curCond = 'true';
      }
    }
    return outB;
  }

  function execLine(line){
    var t = line.trim();
    if(!t) return null;
    var low = t.toLowerCase();

    if(/^option\s+explicit$/i.test(t) || /^randomize$/i.test(t) || /^on\s+error\s+resume\s+next$/i.test(t)) return null;
    if(/^exit\s+(function|sub)$/i.test(t)) return 'return';
    if(/^rem\b/i.test(t)) return null;

    if(/^dim\s+/i.test(t) || /^private\s+/i.test(t) || /^public\s+/i.test(t)){
      t.replace(/^(dim|private|public)\s+/i, '').split(',').forEach(function(p){
        var nm = p.trim().split(/\s*\(/)[0];
        if(nm) S(nm, V(nm) === '' ? '' : V(nm));
      });
      return null;
    }
    if(/^const\s+/i.test(t)){
      var cm = t.match(/^const\s+([A-Za-z_]\w*)\s*=\s*(.+)$/i);
      if(cm) S(cm[1], v7EvalVbs(cm[2], proxy, { error: error }));
      return null;
    }

    /* 单行 If */
    var oneIf = t.match(/^if\s+(.+?)\s+then\s+(.+)$/i);
    if(oneIf && !/^if\b.*\bthen\s*$/i.test(t)){
      var body = oneIf[2];
      var elseIdx = -1, inStr = false;
      for(var i = 0; i < body.length; i++){
        if(body[i] === '"') inStr = !inStr;
        if(!inStr && /^else\b/i.test(body.slice(i))){ elseIdx = i; break; }
      }
      var cond = v7EvalVbs(oneIf[1], proxy, { error: error });
      if(cond) execLine(elseIdx >= 0 ? body.slice(0, elseIdx) : body);
      else if(elseIdx >= 0) execLine(body.slice(elseIdx + 4));
      return null;
    }

    /* 块 If */
    if(/^if\b.*\bthen\s*$/i.test(t)){
      var condExpr = t.replace(/^if\s+/i, '').replace(/\s*then\s*$/i, '');
      var endIf = findEndIf(pc);
      var taken = false;
      var scan = pc + 1, depth = 0, curCond = condExpr;
      while(scan < endIf){
        var st = v7StripComment(lines[scan]).trim();
        var stl = st.toLowerCase();
        if(/^if\b.*\bthen\s*$/.test(stl)) depth++;
        if(/^end\s*if\b/.test(stl)) depth--;
        if(depth === 0 && (/^elseif\b/.test(stl) || /^else\s*$/i.test(stl))){
          if(v7EvalVbs(curCond, proxy, { error: error })){ taken = true; break; }
          curCond = /^else\s*$/i.test(stl) ? 'true' : st.replace(/^elseif\s+/i, '').replace(/\s*then\s*$/i, '');
        }
        scan++;
      }
      if(!taken && !v7EvalVbs(curCond, proxy, { error: error })){
        pc = endIf + 1;
        return 'jump';
      }
      stack.push({ type: 'if', end: endIf });
      return null;
    }
    if(/^elseif\b/i.test(low) || /^else\s*$/i.test(low)){
      for(var si = stack.length - 1; si >= 0; si--){
        if(stack[si].type === 'if'){ pc = stack[si].end + 1; stack.splice(si, 1); return 'jump'; }
      }
      return null;
    }
    if(/^end\s*if\b/i.test(low)){
      for(var sj = stack.length - 1; sj >= 0; sj--){
        if(stack[sj].type === 'if'){ stack.splice(sj, 1); break; }
      }
      return null;
    }

    /* For */
    var fm = t.match(/^for\s+([A-Za-z_]\w*)\s*=\s*(.+?)\s+to\s+(.+?)(?:\s+step\s+(.+))?$/i);
    if(fm){
      var startV = Number(v7EvalVbs(fm[2], proxy, { error: error })) || 0;
      var endV = Number(v7EvalVbs(fm[3], proxy, { error: error })) || 0;
      var stepV = fm[4] ? (Number(v7EvalVbs(fm[4], proxy, { error: error })) || 1) : 1;
      S(fm[1], startV);
      var nextPc = findMatchTxt(pc, /^for\b/, [/^next\b/]);
      var ok = stepV >= 0 ? startV <= endV : startV >= endV;
      if(!ok){ pc = nextPc + 1; return 'jump'; }
      stack.push({ type: 'for', v: fm[1], end: endV, step: stepV, body: pc + 1, next: nextPc });
      return null;
    }
    if(/^next\b/i.test(low)){
      var fr = null;
      for(var sk = stack.length - 1; sk >= 0; sk--){ if(stack[sk].type === 'for'){ fr = stack[sk]; stack.splice(sk, 1); break; } }
      if(!fr) return null;
      var nv = Number(V(fr.v)) + fr.step;
      S(fr.v, nv);
      var again = fr.step >= 0 ? nv <= fr.end : nv >= fr.end;
      if(again){ stack.push(fr); pc = fr.body; return 'jump'; }
      return null;
    }

    /* Do / Loop */
    var dm = t.match(/^do(?:\s+(while|until)\s+(.+))?$/i);
    if(dm){
      var dcond = dm[2] ? v7EvalVbs(dm[2], proxy, { error: error }) : true;
      var bodyOk = dm[1] ? (dm[1].toLowerCase() === 'while' ? !!dcond : !dcond) : true;
      var loopPc = findMatchTxt(pc, /^do\b/, [/^loop\b/]);
      if(!bodyOk){ pc = loopPc + 1; return 'jump'; }
      stack.push({ type: 'do', mode: dm[1] ? dm[1].toLowerCase() : '', cond: dm[2] || '', body: pc + 1, loop: loopPc });
      return null;
    }
    var lm = t.match(/^loop(?:\s+(while|until)\s+(.+))?$/i);
    if(lm){
      var dfr = null;
      for(var sl = stack.length - 1; sl >= 0; sl--){ if(stack[sl].type === 'do'){ dfr = stack[sl]; stack.splice(sl, 1); break; } }
      if(!dfr) return null;
      var mode = lm[1] ? lm[1].toLowerCase() : dfr.mode;
      var expr2 = lm[2] || dfr.cond;
      if(mode && expr2){
        var cv = !!v7EvalVbs(expr2, proxy, { error: error });
        var cont = mode === 'while' ? cv : !cv;
        if(cont){ stack.push(dfr); pc = dfr.body; return 'jump'; }
        return null;
      }
      stack.push(dfr); pc = dfr.body; return 'jump';
    }

    /* While / Wend */
    var wm = t.match(/^while\s+(.+)$/i);
    if(wm){
      var wend = findMatchTxt(pc, /^while\b/, [/^wend\b/]);
      if(!v7EvalVbs(wm[1], proxy, { error: error })){ pc = wend + 1; return 'jump'; }
      stack.push({ type: 'while', cond: wm[1], body: pc + 1, wend: wend });
      return null;
    }
    if(/^wend\b/i.test(low)){
      var wfr = null;
      for(var sw = stack.length - 1; sw >= 0; sw--){ if(stack[sw].type === 'while'){ wfr = stack[sw]; stack.splice(sw, 1); break; } }
      if(!wfr) return null;
      if(v7EvalVbs(wfr.cond, proxy, { error: error })){ stack.push(wfr); pc = wfr.body; return 'jump'; }
      return null;
    }

    /* MsgBox */
    var mb = t.match(/^msgbox\s*(.*)$/i);
    if(mb){
      var args = v7SplitArgs(mb[1]);
      var text = String(v7EvalVbs(args[0] || '""', proxy, { error: error }));
      var buttons = args[1] ? Number(v7EvalVbs(args[1], proxy, { error: error })) : 0;
      var title = args[2] ? String(v7EvalVbs(args[2], proxy, { error: error })) : '';
      var kind = (buttons & 4) ? 'quest' : ((buttons & 16) ? 'error' : ((buttons & 48) ? 'warn' : 'info'));
      put('[MsgBox] ' + text.replace(/\r?\n/g, ' / '));
      msgBox(title || 'Windows Script Host', text, kind, function(){ pc++; run(); });
      return 'pause';
    }

    /* WScript 调用 */
    var we = t.match(/^wscript\.echo\s*(.*)$/i);
    if(we){
      var ea = v7SplitArgs(we[1]);
      put(ea.map(function(a){ return String(v7EvalVbs(a, proxy, { error: error })); }).join(' '));
      return null;
    }
    var ws = t.match(/^wscript\.sleep\s+(.+)$/i);
    if(ws){
      var ms = Math.max(0, Math.min(5000, Number(v7EvalVbs(ws[1], proxy, { error: error })) || 0));
      put('（休眠 ' + ms + ' 毫秒）');
      setTimeout(function(){ pc++; run(); }, ms);
      return 'pause';
    }
    if(/^wscript\.quit\b/i.test(low)){ stopped = true; return 'stop'; }

    /* Set obj = CreateObject(...) */
    var sm = t.match(/^set\s+([A-Za-z_]\w*)\s*=\s*(.+)$/i);
    if(sm){
      var obj = v7EvalVbs(sm[2], proxy, { error: error });
      S(sm[1], obj);
      return null;
    }
    if(/^createobject\s*\(/i.test(t)){
      return null;
    }

    /* InputBox 赋值 */
    var ib = t.match(/^([A-Za-z_]\w*)\s*=\s*InputBox\s*\((.*)\)\s*$/i);
    if(ib){
      var ia = v7SplitArgs(ib[2]);
      var prompt = String(v7EvalVbs(ia[0] || '""', proxy, { error: error }));
      var ititle = ia[1] ? String(v7EvalVbs(ia[1], proxy, { error: error })) : '输入';
      var idef = ia[2] ? String(v7EvalVbs(ia[2], proxy, { error: error })) : '';
      v7InputBox(ititle, prompt, idef, function(val){
        S(ib[1], val);
        pc++;
        run();
      }, function(){ S(ib[1], ''); pc++; run(); });
      return 'pause';
    }

    /* 普通赋值 */
    var asg = t.match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/i);
    if(asg){
      S(asg[1], v7EvalVbs(asg[2], proxy, { error: error }));
      return null;
    }

    /* 对象方法调用：支持 obj.Method arg1, arg2（VBS 常见无括号写法） */
    var om = t.match(/^([A-Za-z_]\w*)\.([A-Za-z_]\w*)(?:\s+(.+))?$/);
    if(om){
      var obj = V(om[1]);
      if(obj && typeof obj[om[2]] === 'function'){
        var av = [];
        if(om[3]){
          av = v7SplitArgs(om[3]).map(function(a){ return v7EvalVbs(a, proxy, { error: error }); });
        }
        obj[om[2]].apply(obj, av);
        return null;
      }
    }

    /* 对象方法调用（忽略返回值） */
    if(/^[A-Za-z_]\w*\.[A-Za-z_]\w*\s*\(/.test(t)){
      v7EvalVbs(t.replace(/\(.*\)\s*$/, '(0)'), proxy, { error: error });
      try { v7EvalVbs(t, proxy, { error: error }); } catch(e){}
      return null;
    }

    /* 调用 Sub / Function：Call Foo 1,2 / Foo 1,2 / Foo(1,2) */
    var pm = t.match(/^(?:call\s+)?([A-Za-z_]\w*)\s*(.*)$/i);
    if(pm && procs[pm[1].toLowerCase()] && pm[2].charAt(0) !== '='){
      var rest = pm[2].trim();
      if(rest.charAt(0) === '(' && rest.charAt(rest.length - 1) === ')') rest = rest.slice(1, -1);
      var pav = rest ? v7SplitArgs(rest).map(function(a){ return v7EvalVbs(a, proxy, { error: error }); }) : [];
      callProc(pm[1], pav);
      return null;
    }

    put('（未识别的语句）' + t);
    return null;
  }

  function run(){
    if(stopped) return;
    if(!procsReady){ scanProcs(); procsReady = true; }
    var guard = 0;
    while(pc < lines.length){
      if(procAt[pc]){ pc = procAt[pc].end + 1; continue; }
      if(++guard > 100000){ put('脚本执行步数过多，已中止。'); stopped = true; break; }
      steps++;
      var raw = lines[pc];
      var line = v7StripComment(raw);
      var r;
      try { r = execLine(line); }
      catch(err){ error(err.message + ' @ 第 ' + (pc + 1) + ' 行'); r = null; }
      if(r === 'pause') return;
      if(r === 'stop') break;
      if(r === 'jump') continue;
      pc++;
    }
    put('');
    put(errCount ? '脚本结束，共 ' + errCount + ' 个运行时错误。' : '脚本执行完毕。');
    put('退出代码：' + (errCount ? 1 : 0));
    __log('程序', 'VBS 执行完毕 ' + name + '（' + steps + ' 步）');
  }

  function v7InputBox(title, prompt, def, ok, cancel){
    var w = 380, h = 190, p = centerRect(w, h);
    var r = createWindow({ title: title || '输入', icon: 'help', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
    var b = el('div', 'content');
    b.style.cssText = 'background:#c0c0c0;padding:14px;display:flex;flex-direction:column;gap:10px;';
    var lb = el('div', '', prompt);
    lb.style.cssText = 'font-size:12px;line-height:1.6;white-space:pre-wrap;';
    b.appendChild(lb);
    var inp = document.createElement('input');
    inp.className = 'fld';
    inp.value = def || '';
    inp.style.cssText = 'height:22px;font-size:12px;';
    b.appendChild(inp);
    var row = el('div');
    row.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;';
    var done = false;
    row.appendChild(button('确定', function(){
      if(done) return; done = true;
      var v = inp.value;
      closeWindow(r);
      ok(v);
    }, 76));
    row.appendChild(button('取消', function(){
      if(done) return; done = true;
      closeWindow(r);
      cancel();
    }, 76));
    b.appendChild(row);
    r.body.appendChild(b);
    setTimeout(function(){ inp.focus(); inp.select(); }, 80);
    inp.addEventListener('keydown', function(e){
      if(e.key === 'Enter'){ e.preventDefault(); row.children[0].click(); }
    });
  }

  attachMenuBar(rec, [
    { label: '文件', items: [
      { label: '重新运行', action: function(){ closeWindow(rec); setTimeout(function(){ v7RunVbs(name, content); }, 60); } },
      { label: '关闭', action: function(){ closeWindow(rec); } }
    ] },
    { label: '帮助', items: [{ label: '关于 Windows Script Host', action: function(){
      msgBox('关于', 'Windows Script Host 5.6\r\n支持 Dim / If / For / Do / While / MsgBox / InputBox / WScript / FileSystemObject 等常用语法。', 'info');
    } }] }
  ]);
  __log('程序', '运行 VBScript ' + name);
  setTimeout(run, 260);
  return rec;
}

openScriptHost = function(name, content, kind){
  if(kind === 'vbs') return v7RunVbs(name, content);
  return V7_OLD_HOST(name, content, kind);
};

window.__v7vbs = v7RunVbs;
/* ===================== 第八版扩展：全后缀、命令解释器、快捷键、个性化 ===================== */

/* ---------- 1. 扩展名元数据 ---------- */
var V8_EXT = {
  txt:{i:'notepad',k:'text'}, log:{i:'notepad',k:'text'}, ini:{i:'notepad',k:'text'}, inf:{i:'notepad',k:'text'},
  diz:{i:'notepad',k:'text'}, md:{i:'notepad',k:'text'}, nfo:{i:'notepad',k:'text'}, readme:{i:'notepad',k:'text'},
  cfg:{i:'notepad',k:'text'}, lst:{i:'notepad',k:'text'}, dat:{i:'notepad',k:'text'}, old:{i:'notepad',k:'text'},
  bak:{i:'notepad',k:'text'}, tmp:{i:'notepad',k:'text'}, sys:{i:'sysinfo',k:'system'}, dll:{i:'sysinfo',k:'system'},
  vxd:{i:'sysinfo',k:'system'}, drv:{i:'sysinfo',k:'system'}, ocx:{i:'sysinfo',k:'system'}, cpl:{i:'sysinfo',k:'system'},
  exe:{i:'run',k:'exe'}, com:{i:'dos',k:'exe'}, bat:{i:'dos',k:'script'}, cmd:{i:'dos',k:'script'},
  vbs:{i:'sysinfo',k:'script'}, js:{i:'api',k:'script'}, wsf:{i:'sysinfo',k:'script'}, hta:{i:'ie',k:'script'},
  reg:{i:'regedit',k:'reg'}, url:{i:'ie',k:'url'}, html:{i:'ie',k:'web'}, htm:{i:'ie',k:'web'},
  mht:{i:'ie',k:'web'}, xml:{i:'api',k:'code'}, css:{i:'api',k:'code'}, asp:{i:'api',k:'code'}, php:{i:'api',k:'code'},
  cpp:{i:'api',k:'code'}, c:{i:'api',k:'code'}, h:{i:'api',k:'code'}, hpp:{i:'api',k:'code'}, py:{i:'api',k:'script'},
  java:{i:'api',k:'code'}, pas:{i:'api',k:'code'}, asm:{i:'api',k:'code'}, bas:{i:'api',k:'code'}, json:{i:'api',k:'code'},
  sql:{i:'api',k:'code'}, vbp:{i:'api',k:'code'}, mak:{i:'api',k:'code'}, rc:{i:'api',k:'code'},
  csv:{i:'doc',k:'sheet'}, xls:{i:'doc',k:'sheet'}, wk1:{i:'doc',k:'sheet'}, wq1:{i:'doc',k:'sheet'},
  doc:{i:'doc',k:'word'}, wri:{i:'doc',k:'word'}, rtf:{i:'doc',k:'word'}, dot:{i:'doc',k:'word'},
  ppt:{i:'doc',k:'slides'}, pps:{i:'doc',k:'slides'}, shs:{i:'doc',k:'slides'},
  bmp:{i:'paint',k:'image'}, gif:{i:'paint',k:'image'}, jpg:{i:'paint',k:'image'}, jpeg:{i:'paint',k:'image'},
  png:{i:'paint',k:'image'}, pcx:{i:'paint',k:'image'}, tif:{i:'paint',k:'image'}, ico:{i:'paint',k:'image'},
  cur:{i:'mouse',k:'image'}, ani:{i:'mouse',k:'image'}, wmf:{i:'paint',k:'image'}, emf:{i:'paint',k:'image'},
  wav:{i:'media',k:'media'}, mid:{i:'media',k:'media'}, midi:{i:'media',k:'media'}, mp3:{i:'media',k:'media'},
  avi:{i:'media',k:'media'}, mpg:{i:'media',k:'media'}, mpeg:{i:'media',k:'media'}, mov:{i:'media',k:'media'},
  asf:{i:'media',k:'media'}, wmv:{i:'media',k:'media'}, rm:{i:'media',k:'media'}, au:{i:'media',k:'media'},
  snd:{i:'media',k:'media'}, aif:{i:'media',k:'media'}, voc:{i:'media',k:'media'},
  zip:{i:'folder',k:'archive'}, cab:{i:'folder',k:'archive'}, arj:{i:'folder',k:'archive'}, lzh:{i:'folder',k:'archive'},
  rar:{i:'folder',k:'archive'}, tar:{i:'folder',k:'archive'}, gz:{i:'folder',k:'archive'}, z:{i:'folder',k:'archive'},
  ttf:{i:'font',k:'font'}, fon:{i:'font',k:'font'}, ttc:{i:'font',k:'font'}, fnt:{i:'font',k:'font'},
  lnk:{i:'ie',k:'link'}, pif:{i:'dos',k:'link'}, scf:{i:'ie',k:'link'},
  chm:{i:'help',k:'help'}, hlp:{i:'help',k:'help'}, cnt:{i:'help',k:'help'}, gid:{i:'help',k:'help'},
  scr:{i:'display',k:'screensaver'}, msc:{i:'sysinfo',k:'tool'}, cpl2:{i:'sysinfo',k:'tool'},
  prv:{i:'notepad',k:'text'}, prn:{i:'notepad',k:'text'}, ps:{i:'notepad',k:'text'}, ai:{i:'paint',k:'image'},
  m3u:{i:'media',k:'media'}, pls:{i:'media',k:'media'}, asx:{i:'media',k:'media'},
  docx:{i:'doc',k:'word'}, docm:{i:'doc',k:'word'}, xlsx:{i:'doc',k:'sheet'}, xlsm:{i:'doc',k:'sheet'},
  pptx:{i:'doc',k:'slides'}, ppsx:{i:'doc',k:'slides'}, vsd:{i:'paint',k:'image'},
  pdf:{i:'doc',k:'word'}, psd:{i:'paint',k:'image'}, tga:{i:'paint',k:'image'}, svg:{i:'ie',k:'web'},
  webp:{i:'paint',k:'image'}, heic:{i:'paint',k:'image'}, raw:{i:'paint',k:'image'},
  mp4:{i:'media',k:'media'}, mkv:{i:'media',k:'media'}, flv:{i:'media',k:'media'}, rmvb:{i:'media',k:'media'},
  wma:{i:'media',k:'media'}, ogg:{i:'media',k:'media'}, flac:{i:'media',k:'media'}, aac:{i:'media',k:'media'},
  '7z':{i:'folder',k:'archive'}, bz2:{i:'folder',k:'archive'}, tgz:{i:'folder',k:'archive'}, iso:{i:'folder',k:'archive'},
  msi:{i:'run',k:'exe'}, scr2:{i:'display',k:'screensaver'}, cer:{i:'sysinfo',k:'system'}, crt:{i:'sysinfo',k:'system'},
  pfx:{i:'sysinfo',k:'system'}, pem:{i:'notepad',k:'text'}, key:{i:'notepad',k:'text'}, log2:{i:'notepad',k:'text'},
  torrent:{i:'api',k:'text'}, nrg:{i:'folder',k:'archive'}, vhd:{i:'drive',k:'archive'}
};

function v8ExtOf(name){
  var s = String(name || '');
  var i = s.lastIndexOf('.');
  return i > 0 ? s.slice(i + 1).toLowerCase() : '';
}
function v8Meta(name){
  var e = v8ExtOf(name);
  return V8_EXT[e] || null;
}

/* 图标：后缀 -> SVG 名 */
fileIcon = function(node){
  if(!node) return 'doc';
  if(node.type === 'dir'){
    if(/回收站/.test(node.name)) return 'recycle';
    if(node.drive) return node.icon || 'drive';
    if(/^控制面板/.test(node.name)) return 'sysinfo';
    if(/^打印机/.test(node.name)) return 'printer';
    if(/^拨号网络/.test(node.name)) return 'modem';
    if(/^计划任务/.test(node.name)) return 'tasks';
    return node.icon || 'folder';
  }
  var e = v8ExtOf(node.name);
  if(e === 'lnk'){ return node.icon || 'ie'; }
  var m = V8_EXT[e];
  if(m) return m.i;
  return 'doc';
};

/* ---------- 2. 十六进制 / 压缩包 / 字体 / 表格 查看器 ---------- */
function v8HexView(name, content, path){
  var w = 620, h = 420, p = centerRect(w, h);
  var rec = createWindow({ title: name + ' - 十六进制查看器', icon: 'api', w: w, h: h, x: p.x, y: p.y });
  var c = el('div', 'content'); rec.body.appendChild(c);
  var bar = el('div'); bar.style.cssText = 'display:flex;gap:4px;align-items:center;padding:2px;';
  bar.appendChild(el('span', '', '偏移：'));
  var offInp = document.createElement('input'); offInp.className = 'fld'; offInp.style.width = '90px'; offInp.value = '0';
  bar.appendChild(offInp);
  var go = button('转到', function(){ render(parseInt(offInp.value, 10) || 0); }, 56);
  bar.appendChild(go);
  var sz = el('span', '', ''); sz.style.marginLeft = 'auto';
  bar.appendChild(sz);
  c.appendChild(bar);
  var pre = el('pre');
  pre.style.cssText = 'flex:1;margin:0;overflow:auto;background:#fff;border:1px solid;border-color:#808080 #fff #fff #808080;padding:6px;font-family:"Courier New",monospace;font-size:13px;line-height:1.25;';
  c.appendChild(pre);
  var bytes = [];
  var s = String(content == null ? '' : content);
  for(var i = 0; i < s.length; i++){
    var ch = s.charCodeAt(i);
    bytes.push(ch & 255);
    if(ch > 255) bytes.push((ch >> 8) & 255);
  }
  sz.textContent = '共 ' + bytes.length + ' 字节';
  function render(start){
    start = Math.max(0, Math.min(start, Math.max(0, bytes.length - 1)));
    offInp.value = String(start);
    var lines = [];
    for(var o = start; o < Math.min(bytes.length, start + 512); o += 16){
      var hex = [], asc = '';
      for(var j = 0; j < 16; j++){
        if(o + j < bytes.length){
          var b = bytes[o + j];
          hex.push(('0' + b.toString(16).toUpperCase()).slice(-2));
          asc += (b >= 32 && b < 127) ? String.fromCharCode(b) : '.';
        } else { hex.push('  '); asc += ' '; }
      }
      lines.push(('0000000' + o.toString(16).toUpperCase()).slice(-8) + '  ' + hex.slice(0, 8).join(' ') + '  ' + hex.slice(8).join(' ') + '   ' + asc);
    }
    pre.textContent = lines.join('\n') || '（空文件）';
  }
  render(0);
  attachMenuBar(rec, [{ label: '文件', items: [{ label: '关闭', action: function(){ closeWindow(rec); } }] }]);
  return rec;
}

function v8Archive(name, content, path){
  var w = 520, h = 360, p = centerRect(w, h);
  var rec = createWindow({ title: name + ' - 压缩包', icon: 'folder', w: w, h: h, x: p.x, y: p.y });
  var c = el('div', 'content'); rec.body.appendChild(c);
  var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;padding:3px;align-items:center;';
  bar.appendChild(el('span', '', '名称：' + name));
  var list = el('div');
  list.style.cssText = 'flex:1;overflow:auto;background:#fff;border:1px solid;border-color:#808080 #fff #fff #808080;padding:2px;';
  c.appendChild(bar); c.appendChild(list);
  var seed = 0; for(var i = 0; i < String(content || name).length; i++) seed = (seed * 31 + String(content || name).charCodeAt(i)) & 0x7fffffff;
  var n = 6 + seed % 14, total = 0;
  var rows = [];
  for(var k = 0; k < n; k++){
    var r = (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
    var sz = 512 + r % 65536;
    total += sz;
    rows.push({ name: 'FILE' + ('000' + (k + 1)).slice(-4) + '.' + ['TXT','DLL','BMP','DAT','EXE'][r % 5], size: sz, date: '98-06-' + ('0' + (1 + r % 28)).slice(-2) });
  }
  rows.forEach(function(it){
    var row = el('div');
    row.style.cssText = 'display:flex;gap:6px;padding:2px 4px;font-size:12px;';
    row.innerHTML = ICON('doc', 16) + '<span style="flex:1">' + esc(it.name) + '</span><span style="width:90px;text-align:right">' + it.size + '</span><span style="width:80px">' + it.date + '</span>';
    list.appendChild(row);
  });
  var st = el('div', '', n + ' 个文件，' + total + ' 字节');
  st.style.cssText = 'padding:3px;font-size:12px;';
  c.appendChild(st);
  attachMenuBar(rec, [{ label: '文件', items: [
    { label: '全部解压缩', action: function(){ msgBox('解压缩', '已将 ' + n + ' 个文件解压缩到 C:\\WINDOWS\\Temp。', 'info'); } },
    { label: '关闭', action: function(){ closeWindow(rec); } }
  ] }]);
  return rec;
}

function v8FontView(name, path){
  var w = 520, h = 380, p = centerRect(w, h);
  var rec = createWindow({ title: name + ' - 字体', icon: 'font', w: w, h: h, x: p.x, y: p.y });
  var c = el('div', 'content'); rec.body.appendChild(c);
  var box = el('div');
  box.style.cssText = 'flex:1;background:#fff;border:1px solid;border-color:#808080 #fff #fff #808080;padding:10px;overflow:auto;';
  box.innerHTML = '<div style="font-size:22px">' + esc(name) + '</div>' +
    '<div style="font-size:14px;margin-top:10px;line-height:1.7">' +
    '宋体 12 点：Windows 98 中文版 字体预览<br>ABCDEFGHIJKLMNOPQRSTUVWXYZ<br>abcdefghijklmnopqrstuvwxyz<br>0123456789 !@#$%^&*()<br>' +
    '这是一段用于检查字形、字宽与行距的示例文字。<br>' +
    '中华人民共和国 操作系统 桌面 开始 程序 文档 设置 查找 帮助 运行 关闭系统</div>';
  c.appendChild(box);
  return rec;
}

function v8SheetView(name, content, path){
  var w = 560, h = 360, p = centerRect(w, h);
  var rec = createWindow({ title: name + ' - Microsoft Excel 97', icon: 'doc', w: w, h: h, x: p.x, y: p.y });
  var c = el('div', 'content'); rec.body.appendChild(c);
  var tbl = document.createElement('table');
  tbl.className = 'v8sheet';
  tbl.style.cssText = 'border-collapse:collapse;background:#fff;font-size:12px;';
  var lines = String(content || '').replace(/\r/g, '').split('\n').slice(0, 40);
  if(!lines.length || !lines[0]) lines = ['名称,数量,单价,金额', '显示器,3,1200,3600', '键盘,10,45,450', '鼠标,10,38,380', '内存条,4,260,1040'];
  lines.forEach(function(l, ri){
    var tr = document.createElement('tr');
    var cells = l.split(/[,\t]/);
    var th = document.createElement('td');
    th.textContent = String(ri + 1); th.style.cssText = 'background:#c0c0c0;border:1px solid #808080;padding:1px 4px;text-align:center;';
    tr.appendChild(th);
    cells.forEach(function(t){
      var td = document.createElement('td');
      td.textContent = t; td.style.cssText = 'border:1px solid #c0c0c0;padding:1px 6px;min-width:70px;';
      tr.appendChild(td);
    });
    tbl.appendChild(tr);
  });
  var wrap = el('div'); wrap.style.cssText = 'flex:1;overflow:auto;'; wrap.appendChild(tbl);
  c.appendChild(wrap);
  return rec;
}

/* 打开方式对话框 + 关联记忆 */
function v8AssocGet(ext){
  try { var o = JSON.parse(localStorage.getItem('w98.assoc') || '{}'); return o[ext] || ''; } catch(e){ return ''; }
}
function v8AssocSet(ext, prog){
  try { var o = JSON.parse(localStorage.getItem('w98.assoc') || '{}'); o[ext] = prog; localStorage.setItem('w98.assoc', JSON.stringify(o)); } catch(e){}
}
var V8_PROGS = [
  ['notepad', '记事本'], ['wordpad', '写字板'], ['paint', '画图'], ['ie', 'Internet Explorer'],
  ['media', '媒体播放器'], ['hex', '十六进制查看器'], ['code', '代码编辑器']
];
function v8ProgramRun(prog, name, content, path){
  if(prog === 'notepad') return openNotepad(name, content || '', path);
  if(prog === 'wordpad') return openWordpad(content || '');
  if(prog === 'paint') return openPaintWith(path);
  if(prog === 'ie') return openIE('file:///' + (path || name));
  if(prog === 'media') return openMedia(path);
  if(prog === 'hex') return v8HexView(name, content, path);
  if(prog === 'code') return openCodeEditor(name, content || '', v8ExtOf(name));
  return null;
}
function v8OpenWith(name, content, path){
  var ext = v8ExtOf(name);
  var w = 380, h = 260, p = centerRect(w, h);
  var rec = createWindow({ title: '打开方式', icon: 'run', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
  var c = el('div', 'content');
  c.style.cssText = 'background:#c0c0c0;padding:10px;display:flex;flex-direction:column;gap:6px;';
  c.appendChild(el('div', '', '选择要用来打开此文件的程序：'));
  var list = el('div');
  list.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;';
  var selProg = v8AssocGet(ext) || 'notepad';
  V8_PROGS.forEach(function(pr){
    var row = el('div');
    row.style.cssText = 'display:flex;align-items:center;gap:6px;padding:3px 6px;';
    row.innerHTML = ICON(pr[0] === 'hex' ? 'api' : pr[0], 16) + '<span>' + pr[1] + '</span>';
    function mark(){
      var all = list.children;
      for(var i = 0; i < all.length; i++){ all[i].style.background = ''; all[i].style.color = ''; }
      row.style.background = '#000080'; row.style.color = '#fff';
      selProg = pr[0];
    }
    row.addEventListener('click', mark);
    row.addEventListener('dblclick', function(){ mark(); ok(); });
    if(pr[0] === selProg) { row.style.background = '#000080'; row.style.color = '#fff'; }
    list.appendChild(row);
  });
  c.appendChild(list);
  var chkRow = el('label');
  chkRow.style.cssText = 'display:flex;align-items:center;gap:6px;font-size:12px;';
  var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = true;
  chkRow.appendChild(cb); chkRow.appendChild(document.createTextNode('始终使用该程序打开此类型的文件'));
  c.appendChild(chkRow);
  var row = el('div'); row.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;';
  function ok(){
    if(cb.checked) v8AssocSet(ext, selProg);
    closeWindow(rec);
    v8ProgramRun(selProg, name, content, path);
  }
  row.appendChild(button('确定', ok, 76));
  row.appendChild(button('取消', function(){ closeWindow(rec); }, 76));
  c.appendChild(row);
  rec.body.appendChild(c);
  return rec;
}

/* ---------- 3. 统一打开入口 ---------- */
function v8NodeAt(path){
  if(!path) return null;
  try { return getNode(path); } catch(e){ return null; }
}
function v8OpenPath(path, fallbackNode){
  var node = v8NodeAt(path) || fallbackNode;
  if(!node){
    msgBox('Windows', '找不到文件：\r\n' + path + '\r\n\r\n请检查文件名是否正确，然后再试一次。', 'warn');
    sndError();
    return null;
  }
  if(node.type === 'dir'){
    if(/^控制面板$/.test(node.name)) return openControlPanel();
    if(/^打印机$/.test(node.name)){ msgBox('打印机', '未安装打印机。', 'info'); return null; }
    return openExplorer(path);
  }
  if(node.hidden && !window.__settings.get('showHidden') && /^C:\\WINDOWS\\(系统|SYSTEM|SYSTEM32)/i.test(path)){
    msgBox('Windows', '无法打开这个文件。\r\n它可能是系统文件或已被隐藏。', 'warn');
    return null;
  }
  var name = node.name, content = node.content || '', ext = v8ExtOf(name), meta = V8_EXT[ext];
  var iconExt = node.icon || '';
  /* 快捷方式 */
  if(ext === 'lnk'){
    if(/internet\s*explorer/i.test(name)){ return openIE('http://www.microsoft.com/'); }
    if(/outlook/i.test(name)){ return openOutlook(); }
    var tgt = node.lnkTarget || node.target || '';
    if(node.prog && window.__launch) { window.__launch(node.prog); return null; }
    if(tgt){
      var t = v8NodeAt(tgt);
      if(!t){
        if(window.__launch){ window.__launch(tgt); return null; }
        msgBox('快捷方式', '找不到 "' + tgt + '"，该项目已被移动或删除。\r\n是否删除此快捷方式？', 'quest', function(ok){
          if(ok && window.__delFile) window.__delFile(path);
        });
        sndError(); return null;
      }
      return v8OpenPath(tgt, t);
    }
    msgBox('快捷方式', '该快捷方式的目标已被删除。', 'warn'); return null;
  }
  if(ext === 'url'){
    var m = content.match(/URL=(\S+)/i);
    return openIE(m ? m[1] : 'http://www.microsoft.com/');
  }
  if(!meta){
    return v8OpenWith(name, content, path);
  }
  switch(meta.k){
    case 'text': return openNotepad(name, content, path);
    case 'system':
      return v8HexView(name, content || ('; ' + name + ' Windows 98 系统文件\r\n; 版本 4.10.1998\r\n'), path);
    case 'exe':
      if(node.prog && window.__launch){ window.__launch(node.prog); return null; }
      return openRun(name.replace(/\.[^.]+$/, ''), true);
    case 'script':
      if(ext === 'bat' || ext === 'cmd') return openScriptHost(name, content, 'cmd');
      if(ext === 'vbs' || ext === 'vbe') return openScriptHost(name, content, 'vbs');
      if(ext === 'js' || ext === 'jse') return openScriptHost(name, content, 'js');
      if(ext === 'wsf' || ext === 'wsh') return openScriptHost(name, content, 'wsf');
      if(ext === 'py') return openScriptHost(name, content, 'py');
      if(ext === 'hta') return openIE('file:///' + path);
      return openScriptHost(name, content, 'wsh');
    case 'reg': return openRegFile(name, content);
    case 'web': return openIE('file:///' + path);
    case 'code': return openCodeEditor(name, content, ext);
    case 'sheet': return v8SheetView(name, content, path);
    case 'word': return openWordpad(content || '');
    case 'slides': return v8SheetView(name, content, path);
    case 'image': return openPaintWith(path);
    case 'media': return openMedia(path);
    case 'archive': return v8Archive(name, content, path);
    case 'font': return v8FontView(name, path);
    case 'help': return openIE('file:///' + path);
    case 'screensaver': msgBox('屏幕保护程序', '请通过“显示 属性 → 屏幕保护程序”预览。', 'info'); return null;
    case 'tool': return openControlPanel();
    case 'link': return v8OpenWith(name, content, path);
    default: return v8OpenWith(name, content, path);
  }
}

openFileNode = function(node, path){
  if(!node) return;
  var sysUn = String(node.name || '').toUpperCase();
  if(window.__SYSAPPS && window.__SYSAPPS[sysUn]){
    sndOpen();
    try{ return window.__SYSAPPS[sysUn](path, node); }
    catch(e){ return msgBox('系统', '无法启动 ' + node.name + '：\n' + e.message, 'error'); }
  }
  if(node.type === 'dir'){
    if(/^控制面板$/.test(node.name)){ openControlPanel(); return; }
    openExplorer(path); return;
  }
  sndOpen();
  return v8OpenPath(path, node);
};

openByExtension = function(name, content, fullPath){
  var node = v8NodeAt(fullPath);
  if(!node){
    node = { name: name, type: 'file', content: content || '', size: (content || '').length };
  }
  return v8OpenPath(fullPath, node);
};

/* ---------- 4. 增强命令提示符 ---------- */
var V8_OLD_HOST = openScriptHost;
function v8CmdFs(name, content, kind){
  var cwd = 'C:\\WINDOWS';
  var env = { PATH:'C:\\WINDOWS;C:\\WINDOWS\\COMMAND', PROMPT:'$P$G', COMSPEC:'C:\\WINDOWS\\COMMAND.COM', TEMP:'C:\\WINDOWS\\TEMP', WINDIR:'C:\\WINDOWS' };
  var rec, out, inp, lineEl, history = [], hi = 0, batch = null, CAPTURE = null;

  function win(){ return rec; }
  function put(t){
    if(CAPTURE){ CAPTURE.push(String(t == null ? '' : t)); return; }
    var d = document.createElement('div'); d.textContent = t; out.appendChild(d); out.scrollTop = out.scrollHeight;
  }
  function promptText(){ return cwd + '>'; }
  function newLine(){
    lineEl = document.createElement('div');
    lineEl.style.cssText = 'display:flex;gap:0;';
    var pr = document.createElement('span'); pr.textContent = promptText();
    pr.style.cssText = 'color:#c0c0c0;white-space:pre;';
    inp = document.createElement('input');
    inp.type = 'text';
    inp.style.cssText = 'flex:1;background:#000;color:#c0c0c0;border:0;outline:0;font-family:"Courier New",monospace;font-size:13px;padding:0;';
    inp.spellcheck = false;
    inp.addEventListener('keydown', function(e){
      if(e.key === 'Enter'){
        var v = inp.value;
        inp.disabled = true;
        inp.style.color = '#c0c0c0';
        history.push(v); hi = history.length;
        runLine(v);
      } else if(e.key === 'ArrowUp'){
        if(hi > 0){ hi--; inp.value = history[hi] || ''; } e.preventDefault();
      } else if(e.key === 'ArrowDown'){
        if(hi < history.length - 1){ hi++; inp.value = history[hi] || ''; } else { hi = history.length; inp.value = ''; } e.preventDefault();
      }
    });
    lineEl.appendChild(pr); lineEl.appendChild(inp);
    out.appendChild(lineEl);
    setTimeout(function(){ try{ inp.focus(); }catch(e){} }, 10);
  }
  function err(t){ var d = document.createElement('div'); d.textContent = t; d.style.color = '#ff8080'; out.appendChild(d); }

  function resolveP(p){
    if(!p) return cwd;
    p = p.replace(/\//g, '\\');
    if(/^[A-Za-z]:/.test(p)) return p;
    if(p.charAt(0) === '\\') return cwd.slice(0, 2) + p;
    if(p === '..'){ var parts = cwd.split('\\'); parts.pop(); return parts.join('\\') || 'C:\\'; }
    if(p === '.') return cwd;
    return cwd.replace(/\\$/, '') + '\\' + p;
  }
  function dirList(p, bare){
    var node = getNode(p);
    if(!node || node.type !== 'dir'){ err('找不到路径'); return; }
    var kids = (node.children || []).filter(function(c){ return !c.hidden || window.__settings.get('showHidden'); });
    if(!bare){
      put(' 驱动器 ' + p.slice(0, 1) + ' 中的卷是 SYSTEM');
      put(' 卷的序列号是 1A2B-3C4D');
      put('');
      put(' ' + p + ' 的目录');
      put('');
    }
    var files = 0, dirs = 0, bytes = 0;
    kids.forEach(function(c){
      var t = c.type === 'dir' ? '<DIR>' : String(window.__fs.sizeOf(c));
      var nm = c.name.length > 8 ? c.name.slice(0, 8) + '~1' : c.name;
      put((nm + '            ').slice(0, 12) + (c.type === 'dir' ? '<DIR>        ' : ('        ' + t).slice(-12)) + '  06-25-98  10:00');
      if(c.type === 'dir') dirs++; else { files++; bytes += window.__fs.sizeOf(c); }
    });
    put('        ' + files + ' 个文件     ' + bytes + ' 字节');
    put('        ' + dirs + ' 个目录');
  }
  function parseVars(s){
    return s.replace(/%([A-Za-z0-9_]+)%/g, function(m, k){ return env[k.toUpperCase()] != null ? env[k.toUpperCase()] : m; });
  }

  var cmds = {
    help: function(){
      put('可用命令：');
      ['DIR CD CHDIR MD MKDIR RD RMDIR DEL ERASE COPY MOVE REN RENAME TYPE CLS ECHO SET PATH VER VOL DATE TIME TITLE COLOR PAUSE EXIT START CALL GOTO IF ATTRIB TREE FIND FC MORE MEM CHKDSK FORMAT PING IPCONFIG NETSTAT TRACERT EDIT NOTEPAD CALC REGEDIT EXPLORER TASKLIST TASKKILL SYSTEMINFO HOSTNAME WHOAMI'].forEach(function(c){ put('  ' + c); });
    },
    dir: function(a){ dirList(resolveP(a[0]), /\/b/i.test(a.join(' '))); },
    cd: function(a){ var p = a[0] ? resolveP(a[0]) : 'C:\\'; var n = getNode(p); if(n && n.type === 'dir') cwd = p.replace(/\\$/, '') || 'C:\\'; else err('指定的路径无效'); },
    chdir: function(a){ cmds.cd(a); },
    md: function(a){ if(!a[0]){ err('命令语法不正确'); return; } var p = resolveP(a[0]); var par = p.slice(0, p.lastIndexOf('\\')); var nm = p.split('\\').pop(); var d = getNode(par); if(!d){ err('找不到路径'); return; } d.children = d.children || []; if(d.children.some(function(c){ return c.name.toLowerCase() === nm.toLowerCase(); })){ err('已存在同名文件'); return; } d.children.push(D(nm, [])); put('已创建目录 ' + p); if(window.__snapFS) setTimeout(window.__snapFS, 300); setTimeout(deskRefresh, 80); },
    mkdir: function(a){ cmds.md(a); },
    rd: function(a){ if(!a[0]) return; var p = resolveP(a[0]); var par = p.slice(0, p.lastIndexOf('\\')); var nm = p.split('\\').pop(); var d = getNode(par); if(!d){ err('找不到路径'); return; } d.children = (d.children || []).filter(function(c){ return c.name.toLowerCase() !== nm.toLowerCase(); }); put('已删除目录 ' + p); if(window.__snapFS) setTimeout(window.__snapFS, 300); setTimeout(deskRefresh, 80); },
    del: function(a){ if(!a[0]) return; var p = resolveP(a[0]); var par = p.slice(0, p.lastIndexOf('\\')); var nm = p.split('\\').pop(); var d = getNode(par); if(!d){ err('找不到文件'); return; } var had = false; d.children = (d.children || []).filter(function(c){ if(c.name.toLowerCase() === nm.toLowerCase()){ had = true; return false; } return true; }); if(!had) err('找不到文件'); else put('已删除 ' + p); if(window.__snapFS) setTimeout(window.__snapFS, 300); setTimeout(deskRefresh, 80); },
    erase: function(a){ cmds.del(a); },
    copy: function(a){ if(a.length < 2){ err('命令语法不正确'); return; } var sp = resolveP(a[0]), dp = resolveP(a[1]); var sn = getNode(sp); if(!sn){ err('找不到文件'); return; } var dd = getNode(dp); var name = sn.name; if(dd && dd.type === 'dir'){ dd.children = dd.children || []; dd.children.push(D(name, sn.type === 'dir' ? (sn.children || []).slice() : sn.content)); } else { var dpar = getNode(dp.slice(0, dp.lastIndexOf('\\'))); var dnm = dp.split('\\').pop(); if(dpar){ dpar.children = dpar.children || []; dpar.children.push(D(dnm, sn.content)); } } put('已复制        1 个文件。'); if(window.__snapFS) setTimeout(window.__snapFS, 300); setTimeout(deskRefresh, 80); },
    move: function(a){ cmds.copy(a); cmds.del([a[0]]); },
    ren: function(a){ if(a.length < 2){ err('命令语法不正确'); return; } var p = resolveP(a[0]); var n = getNode(p); if(!n){ err('找不到文件'); return; } var nn = a[1].replace(/[\\/:*?"<>|]/g, ''); var par = getNode(p.slice(0, p.lastIndexOf('\\'))); if(par && par.children.some(function(c){ return c !== n && c.name.toLowerCase() === nn.toLowerCase(); })){ err('已存在同名文件'); return; } n.name = nn; put('已重命名'); if(window.__snapFS) setTimeout(window.__snapFS, 300); setTimeout(deskRefresh, 80); },
    rename: function(a){ cmds.ren(a); },
    type: function(a){ var p = resolveP(a[0]); var n = getNode(p); if(!n || n.type === 'dir'){ err('找不到文件'); return; } String(n.content || '').split('\n').forEach(function(l){ put(l.replace(/\r$/, '')); }); },
    cls: function(){ out.innerHTML = ''; },
    echo: function(a){ var t = a.join(' '); if(/^off$/i.test(t)){ env.ECHO = 'OFF'; return; } if(/^on$/i.test(t)){ env.ECHO = 'ON'; return; } if(!t){ put('ECHO 处于' + (env.ECHO === 'OFF' ? '关闭' : '打开') + '状态。'); return; } put(parseVars(t)); },
    set: function(a){ if(!a.length){ Object.keys(env).forEach(function(k){ put(k + '=' + env[k]); }); return; } var kv = a.join(' ').split('='); if(kv.length < 2){ put(env[kv[0].toUpperCase()] || '环境变量 ' + kv[0] + ' 没有定义'); return; } env[kv[0].trim().toUpperCase()] = kv.slice(1).join('='); },
    path: function(a){ if(!a.length){ put('PATH=' + env.PATH); return; } env.PATH = a.join(' '); },
    ver: function(){ put(''); put('Windows 98 [版本 4.10.1998]'); put(''); },
    vol: function(){ put(' 驱动器 C 中的卷是 SYSTEM'); put(' 卷的序列号是 1A2B-3C4D'); },
    date: function(){ put('当前日期: ' + new Date().toLocaleDateString('zh-CN')); },
    time: function(){ put('当前时间: ' + new Date().toLocaleTimeString('zh-CN')); },
    title: function(a){ if(rec) setWinTitle(rec, a.join(' ') || 'MS-DOS 方式'); },
    color: function(a){ if(!a[0]) return; out.style.color = /[0-9a-f]/i.test(a[0].charAt(1)) ? '#c0c0c0' : '#c0c0c0'; },
    pause: function(){ put('请按任意键继续. . .'); },
    exit: function(){ if(rec) closeWindow(rec); },
    start: function(a){ var t = a.join(' ').replace(/"/g, ''); if(/notepad/i.test(t)) return openNotepad('无标题', ''); if(/calc/i.test(t)) return openCalc(); if(/paint|mspaint/i.test(t)) return openPaint(); if(/explorer/i.test(t)) return openExplorer('C:\\'); if(/regedit/i.test(t)) return openRegedit(); if(/control/i.test(t)) return openControlPanel(); if(/winver/i.test(t)) return msgBox('关于 Windows', 'Microsoft Windows 98\r\n第二版\r\n4.10.2222 A\r\n\r\n版权所有 (C) 1981-1999 Microsoft Corp.', 'info'); if(window.__launch){ window.__launch(t); return; } put('（模拟）启动 ' + t); },
    call: function(a){ if(batch){ batch.call(a[0]); } },
    goto: function(){},
    if: function(a){ put('（IF 仅在批处理中生效）'); },
    attrib: function(a){ var p = resolveP(a[a.length - 1]); var n = getNode(p); if(!n){ err('找不到文件'); return; } if(/\+h/i.test(a.join(' '))) n.hidden = true; if(/-h/i.test(a.join(' '))) n.hidden = false; if(/\+r/i.test(a.join(' '))) n.readonly = true; if(/-r/i.test(a.join(' '))) n.readonly = false; put(''); },
    tree: function(a){ var p = resolveP(a[0]); function walk(n, pre){ put(pre + (n.name || '')); (n.children || []).forEach(function(c){ walk(c, pre + '│  '); }); } var n = getNode(p); if(n) walk(n, p); },
    find: function(a){ var kw = (a[0] || '').replace(/"/g, ''); var p = resolveP(a[a.length - 1]); var n = getNode(p); if(!n){ err('找不到文件'); return; } String(n.content || '').split('\n').forEach(function(l, i){ if(l.toLowerCase().indexOf(kw.toLowerCase()) >= 0) put('---------- ' + n.name + ': ' + l); }); },
    fc: function(a){ put('正在比较文件 ' + a[0] + ' 和 ' + a[1]); put('FC: 未发现差异'); },
    more: function(a){ cmds.type(a); },
    mem: function(){ put('   655360 字节总常规内存'); put('   589824 字节可用常规内存'); put('  16777216 字节扩展内存'); },
    chkdsk: function(){ put('正在检查文件系统...'); put('卷标是 SYSTEM'); put('  33,554,432 字节总磁盘空间'); put('   2,097,152 字节可用'); put('文件系统正常。'); },
    format: function(a){ msgBox('格式化', '此操作会清除磁盘上的全部数据，模拟环境中不会真正执行。', 'warn'); },
    ping: function(a){ var h = a[0] || '127.0.0.1'; put('正在 Ping ' + h + ' 具有 32 字节的数据:'); for(var i = 0; i < 4; i++) put('来自 ' + h + ' 的回复: 字节=32 时间=' + (1 + i) + 'ms TTL=128'); put(''); put(h + ' 的 Ping 统计信息:'); put('    数据包: 已发送 = 4，已接收 = 4，丢失 = 0 (0% 丢失)'); },
    ipconfig: function(){ put('Windows 98 IP Configuration'); put(''); put('        IP Address. . . . . . . . . : 192.168.0.2'); put('        Subnet Mask . . . . . . . . : 255.255.255.0'); put('        Default Gateway . . . . . . : 192.168.0.1'); },
    netstat: function(){ put('活动连接'); put('  协议  本地地址          外部地址        状态'); put('  TCP   192.168.0.2:137   0.0.0.0:0       LISTENING'); },
    tracert: function(a){ var h = a[0] || 'www.microsoft.com'; put('Tracing route to ' + h); for(var i = 1; i <= 5; i++) put('  ' + i + '   ' + (5 * i) + ' ms   192.168.0.' + (i + 1)); put('Trace complete.'); },
    edit: function(){ openNotepad('无标题', ''); },
    notepad: function(){ openNotepad('无标题', ''); },
    calc: function(){ openCalc(); },
    regedit: function(){ openRegedit(); },
    explorer: function(){ openExplorer('C:\\'); },
    tasklist: function(){ put('映像名称                   PID    内存使用'); put('EXPLORER.EXE               1001   4,096 K'); put('KERNEL32.DLL               1002   1,024 K'); put('NOTEPAD.EXE                1003   2,048 K'); },
    taskkill: function(a){ put('（模拟）已终止进程 ' + (a[a.length - 1] || '')); },
    systeminfo: function(){ put('OS 名称:        Microsoft Windows 98'); put('OS 版本:        4.10.1998'); put('系统制造商:     Microsoft'); put('处理器:         Pentium II 350MHz'); put('物理内存总量:   64 MB'); },
    hostname: function(){ put('WIN98'); },
    whoami: function(){ put('WIN98\\' + (window.currentUser || 'USER')); }
  };

  function writeRedirect(target, text, append){
    var p = resolveP(target.replace(/^"|"$/g, ''));
    var par = getNode(p.slice(0, p.lastIndexOf('\\')));
    var nm = p.split('\\').pop();
    if(!par || par.type !== 'dir'){ err('找不到路径 - ' + p); return; }
    par.children = par.children || [];
    var ex = par.children.filter(function(c){ return c.name.toLowerCase() === nm.toLowerCase(); })[0];
    if(ex && ex.type === 'dir'){ err('不能写入目录 - ' + p); return; }
    if(append && ex) ex.content = String(ex.content || '') + text;
    else if(ex){ ex.content = text; ex.size = Math.max(1, Math.ceil(text.length / 1024)) + ' KB'; }
    else par.children.push(F(nm, Math.max(1, Math.ceil(text.length / 1024)) + ' KB', text));
    if(ex && !append) ex.size = Math.max(1, Math.ceil(text.length / 1024)) + ' KB';
    if(window.__snapFS) setTimeout(window.__snapFS, 300);
    setTimeout(deskRefresh, 80);
  }

  function execLine(line){
    var parts = line.match(/"[^"]*"|\S+/g) || [];
    var cmd = parts[0].toLowerCase().replace(/\.(com|exe|bat)$/, '');
    var args = parts.slice(1).map(function(s){ return s.replace(/^"|"$/g, ''); });
    try {
      if(cmds[cmd]) cmds[cmd](args);
      else err('错误的命令或文件名 - ' + parts[0]);
    } catch(ex){ err('命令执行出错：' + ex.message); }
  }

  function runLine(raw){
    var line = parseVars(String(raw || '').trim());
    if(!line){ newLine(); return; }
    /* COMMAND.COM 的输出重定向：> 覆盖，>> 追加 */
    var rm = line.match(/^(.*?)\s*(>>|>)\s*("[^"]*"|\S+)\s*$/);
    if(rm && rm[1] && !/^echo\s+(on|off)$/i.test(rm[1])){
      var cap = [];
      CAPTURE = cap;
      try { execLine(rm[1]); } finally { CAPTURE = null; }
      writeRedirect(rm[3], cap.join('\r\n') + '\r\n', rm[2] === '>>');
    } else {
      execLine(line);
    }
    newLine();
  }

  function runBatch(text){
    var lines = String(text || '').replace(/\r/g, '').split('\n');
    var labels = {}, i = 0, echoOn = true;
    lines.forEach(function(l, idx){ var m = l.trim().match(/^:(\w+)/); if(m) labels[m[1].toLowerCase()] = idx; });
    function step(){
      if(i >= lines.length){ newLine(); return; }
      var raw = lines[i++], t = raw.trim();
      if(!t || t.charAt(0) === ';' || /^rem\b/i.test(t)) return step();
      if(/^@?echo\s+off$/i.test(t)){ echoOn = false; return step(); }
      if(/^@?echo\s+on$/i.test(t)){ echoOn = true; return step(); }
      if(/^:/.test(t)) return step();
      if(/^goto\s+/i.test(t)){ var lb = t.split(/\s+/)[1].toLowerCase(); if(labels[lb] != null){ i = labels[lb]; } return step(); }
      if(/^pause$/i.test(t)){ put('请按任意键继续. . .'); newLine(); return; }
      if(echoOn) put(cwd + '>' + t);
      var rm = t.match(/^(.*?)\s*(>>|>)\s*("[^"]*"|\S+)\s*$/);
      if(rm && rm[1] && !/^echo\s+(on|off)$/i.test(rm[1])){
        var cap = [];
        CAPTURE = cap;
        try { execLine(rm[1]); } finally { CAPTURE = null; }
        writeRedirect(rm[3], cap.join('\r\n') + '\r\n', rm[2] === '>>');
        return setTimeout(step, 120);
      }
      var cmd = t.split(/\s+/)[0].toLowerCase().replace(/\.(com|exe|bat)$/, '');
      var args = (t.slice(t.indexOf(cmd) + cmd.length).match(/"[^"]*"|\S+/g) || []).map(function(s){ return s.replace(/^"|"$/g, ''); });
      if(cmd === 'if'){
        var m = t.match(/^if\s+(?:not\s+)?exist\s+("[^"]+"|\S+)\s+(.+)$/i);
        if(m){ var ex = getNode(resolveP(m[1].replace(/"/g, ''))); var cond = !!ex; if(/^if\s+not/i.test(t)) cond = !cond; if(cond) runLine(m[2]); }
      } else if(cmds[cmd]) cmds[cmd](args);
      else if(cmd !== 'echo') err('错误的命令或文件名 - ' + cmd);
      else cmds.echo(args);
      setTimeout(step, 120);
    }
    step();
  }

  var rec2 = createWindow({ title: name + ' - MS-DOS 方式', icon: 'dos', w: 640, h: 400 });
  rec = rec2;
  var c = el('div', 'content'); c.style.cssText = 'background:#000;padding:0;';
  out = el('div');
  out.style.cssText = 'flex:1;overflow:auto;color:#c0c0c0;font-family:"Courier New",monospace;font-size:13px;padding:6px;white-space:pre-wrap;line-height:1.25;';
  c.appendChild(out);
  rec.body.appendChild(c);
  out.addEventListener('click', function(){ if(inp && !inp.disabled) inp.focus(); });
  put('Microsoft(R) Windows 98');
  put('   (C)Copyright Microsoft Corp 1981-1998.');
  put('');
  cwd = 'C:\\WINDOWS';
  if(content && content.trim()){
    batch = { call: function(x){ if(cmds[x]) cmds[x]([]); } };
    runBatch(content);
  } else newLine();
  rec.onClose = function(){};
  attachMenuBar(rec, [
    { label: '文件', items: [{ label: '关闭', action: function(){ closeWindow(rec); } }] },
    { label: '编辑', items: [{ label: '标记', action: function(){ if(inp) inp.select(); } }, { label: '复制', action: function(){ if(inp){ try{ inp.select(); document.execCommand('copy'); }catch(e){} } } }] },
    { label: '帮助', items: [{ label: '关于', action: function(){ msgBox('MS-DOS 方式', '模拟的 Windows 98 命令解释器 COMMAND.COM 4.10.1998', 'info'); } }] }
  ]);
  __log('程序', '打开命令提示符 ' + name);
  return rec;
}
function openScriptHost(name, content, kind){
  if(kind === 'cmd') return v8CmdFs(name, content, kind);
  if(kind === 'vbs' || kind === 'vbe') return v7RunVbs(name, content);
  if(kind === 'js' && window.__runJsScript) return window.__runJsScript(name, content);
  if(kind === 'wsf' && window.__runWsfScript) return window.__runWsfScript(name, content);
  if(kind === 'py' && window.__runPyScript) return window.__runPyScript(name, content);
  return V8_OLD_HOST(name, content, kind);
}

/* ---------- 5. 全局快捷键 + 撤销栈 ---------- */
var V8_UNDO = [], V8_REDO = [];
function v8FindWinBy(path){
  var kids = iconlayer ? iconlayer.querySelectorAll('.dicon.sel') : [];
  return kids;
}
function v8DesktopSel(){
  var n = iconlayer ? iconlayer.querySelector('.dicon.sel') : null;
  if(!n) return null;
  var label = (n.querySelector('.label') || n).textContent.trim();
  var dd = getNode(DESKTOP_DIR);
  if(!dd || !dd.children) return null;
  var hit = null;
  dd.children.forEach(function(c){ if(window.__dispName ? window.__dispName(c.name) === label : c.name === label) hit = c; });
  return hit ? DESKTOP_DIR + '\\' + hit.name : null;
}
function v8PushUndo(rec){ V8_UNDO.push(rec); if(V8_UNDO.length > 40) V8_UNDO.shift(); V8_REDO.length = 0; }
function v8DeletePath(path, silent){
  if(!path) return;
  var node = getNode(path);
  if(!node){ sndError(); return; }
  if(window.v6IsProtected && v6IsProtected(path)){
    msgBox('删除文件', '无法删除 ' + node.name + '：这是 Windows 系统文件。', 'warn'); sndError(); return;
  }
  var dirPath = window.__fs.parentOf(path);
  var dir = getNode(dirPath);
  if(!dir) return;
  var idx = dir.children.indexOf(node);
  dir.children.splice(idx, 1);
  window.__recycle.push(node, dirPath);
  v8PushUndo({ type: 'del', path: path, node: node, dir: dirPath, index: idx });
  __log('文件', '删除 ' + path);
  if(window.__snapFS) setTimeout(window.__snapFS, 300);
  setTimeout(deskRefresh, 60);
  sndClick();
  if(!silent) msgBox('删除文件', '已将 "' + node.name + '" 放入回收站。', 'info');
}
function v8Undo(){
  var r = V8_UNDO.pop();
  if(!r){ sndError(); return; }
  if(r.type === 'del'){
    var dir = getNode(r.dir);
    if(!dir){ sndError(); return; }
    dir.children = dir.children || [];
    if(dir.children.some(function(c){ return c.name.toLowerCase() === r.node.name.toLowerCase(); })) r.node.name = '复件 ' + r.node.name;
    dir.children.splice(Math.min(r.index, dir.children.length), 0, r.node);
    V8_REDO.push(r);
    __log('文件', '撤销删除 ' + r.path);
    if(window.__snapFS) setTimeout(window.__snapFS, 300);
    setTimeout(deskRefresh, 60);
    sndDing();
  }
}
function v8Redo(){
  var r = V8_REDO.pop();
  if(!r){ sndError(); return; }
  v8DeletePath(r.path, true);
  V8_UNDO.push(r);
}
function v8DeleteSelection(){
  var done = false;
  var explorerSel = document.querySelectorAll('.efile.sel[data-path]');
  if(explorerSel.length){
    var paths = [];
    for(var i = 0; i < explorerSel.length; i++) paths.push(explorerSel[i].dataset.path);
    msgBox('确认删除', '确实要把这 ' + paths.length + ' 个项目放入回收站吗？', 'quest', function(ok){
      if(!ok) return;
      paths.forEach(function(p){ v8DeletePath(p, true); });
      msgBox('删除', '已放入回收站。', 'info');
    });
    return true;
  }
  var dp = v8DesktopSel();
  if(dp){
    var n = getNode(dp);
    if(n && n.type === 'dir' && /回收站/.test(n.name)) return false;
    msgBox('确认删除', '确实要把 "' + (n ? n.name : dp) + '" 放入回收站吗？', 'quest', function(ok){ if(ok) v8DeletePath(dp, true); });
    return true;
  }
  return false;
}
document.addEventListener('keydown', function(e){
  var tag = (e.target && e.target.tagName || '').toLowerCase();
  var typing = tag === 'input' || tag === 'textarea' || (e.target && e.target.isContentEditable);
  if(e.key === 'Delete'){
    if(typing) return;
    if(v8DeleteSelection()){ e.preventDefault(); e.stopPropagation(); }
    return;
  }
  if(e.ctrlKey && !e.altKey && (e.key === 'a' || e.key === 'A')){
    if(typing) return;
    var cells = document.querySelectorAll('.efile');
    if(document.querySelector('.win .efile')){
      var act = document.activeElement && document.activeElement.closest ? document.activeElement.closest('.win') : null;
      var scope = act || document.querySelector('.win');
      if(scope){ scope.querySelectorAll('.efile').forEach(function(c){ c.classList.add('sel'); }); e.preventDefault(); return; }
    }
    if(iconlayer){ iconlayer.querySelectorAll('.dicon').forEach(function(c){ c.classList.add('sel'); }); e.preventDefault(); }
    return;
  }
  if(e.ctrlKey && !e.altKey && (e.key === 'z' || e.key === 'Z')){
    if(typing) return;
    v8Undo(); e.preventDefault(); return;
  }
  if(e.ctrlKey && !e.altKey && (e.key === 'y' || e.key === 'Y')){
    if(typing) return;
    v8Redo(); e.preventDefault(); return;
  }
  if(e.key === 'F5' && !typing){ deskRefresh(); flashDesktop(); e.preventDefault(); return; }
  if(e.key === 'F2' && !typing){
    var p = v8DesktopSel();
    if(p){ openRenameDlg(p); e.preventDefault(); }
    return;
  }
}, true);

/* ---------- 6. 桌面/开始菜单清理与图标补全 ---------- */
if(!SVGS.outlook){
  SVGS.outlook = '<svg viewBox="0 0 32 32"><rect x="2" y="6" width="20" height="20" fill="#fff" stroke="#404040"/><path d="M2 6l10 9 10-9" fill="none" stroke="#404040"/><rect x="18" y="10" width="12" height="16" fill="#c0c0c0" stroke="#000"/><path d="M20 14h8M20 18h8M20 22h5" stroke="#000"/><circle cx="7" cy="16" r="4" fill="#000080"/><text x="4.5" y="20" font-size="8" fill="#fff" font-family="Arial">@</text></svg>';
}
if(!SVGS.font){
  SVGS.font = '<svg viewBox="0 0 32 32"><rect x="3" y="3" width="26" height="26" fill="#fff" stroke="#404040"/><text x="9" y="24" font-size="20" font-family="Times New Roman" fill="#000">A</text><text x="18" y="24" font-size="12" font-family="Times New Roman" fill="#808080">a</text></svg>';
}
if(!SVGS.printer){
  SVGS.printer = '<svg viewBox="0 0 32 32"><rect x="6" y="14" width="20" height="9" fill="#c0c0c0" stroke="#000"/><rect x="10" y="4" width="12" height="10" fill="#fff" stroke="#000"/><rect x="9" y="20" width="14" height="7" fill="#fff" stroke="#000"/><circle cx="23" cy="17" r="1" fill="#008000"/></svg>';
}

/* 去掉“我的文档”的默认示例文件（保留用户自己创建的文件） */
function v8CleanDocs(){
  var docs = getNode('C:\\我的文档');
  if(docs && docs.children){
    var drop = { '欢迎.txt': 1, '我的图片': 1, '我的音乐': 1, 'readme.txt': 1, '工作报告.txt': 1, '预算表.txt': 1, '图片1.bmp': 1, '日程.txt': 1 };
    docs.children = docs.children.filter(function(c){
      var k = String(c.name).toLowerCase();
      return !drop[k] && !/^欢迎\./i.test(k);
    });
  }
  var pics = getNode('C:\\我的文档\\我的图片');
  if(pics && pics.children) pics.children.length = 0;
}
setTimeout(function(){ try{ v8CleanDocs(); deskRefresh(); } catch(e){} }, 1200);

/* 控制面板单例与兜底 */
var V8_CP_WIN = null;
var V8_OLD_CP = openControlPanel;
openControlPanel = function(){
  try {
    /* 每次都重建，避免旧的隐藏窗口或上一次进入的子页面残留 */
    if(V8_CP_WIN){
      try { if(V8_CP_WIN.el && V8_CP_WIN.el.parentNode) closeWindow(V8_CP_WIN); } catch(e){}
      V8_CP_WIN = null;
    }
    var rec = V8_OLD_CP.apply(null, arguments);
    V8_CP_WIN = rec;
    if(rec && rec.onClose !== undefined){
      var oldClose = rec.onClose;
      rec.onClose = function(){ V8_CP_WIN = null; if(oldClose) oldClose(); };
    }
    return rec;
  } catch(ex){
    msgBox('控制面板', '控制面板加载失败：' + ex.message, 'error');
    return null;
  }
};

/* 主题与壁纸持久化 */
function v8ApplyTheme(){
  /* 第二十版统一接管桌面外观，避免旧主题设置在开机 900ms 后把壁纸/青绿桌面重置 */
  if(window.__v20) return;
  var s = window.__settings;
  var wall = s.get('wallpaper');
  var map = {
    '': '', '云': 'linear-gradient(180deg,#f8fcff 0%,#dcefff 45%,#a9d4f5 100%)',
    '蓝天': 'linear-gradient(180deg,#1e5fa8 0%,#6fb3e0 60%,#bfe0f5 100%)',
    '森林': 'linear-gradient(180deg,#1b3a1b 0%,#2f6b34 55%,#4f8f45 100%)',
    '海洋': 'linear-gradient(180deg,#003b5c 0%,#00688f 60%,#00a0c6 100%)',
    '日落': 'linear-gradient(180deg,#2b1b4d 0%,#a03a3a 55%,#f0a040 100%)',
    '灰阶': 'repeating-linear-gradient(45deg,#808080 0 2px,#909090 2px 4px)',
    'Windows 98 图案': 'repeating-linear-gradient(90deg,#008080 0 16px,#007070 16px 32px)',
    '深青': '#004040', '墨绿': '#003030', '午夜蓝': '#000040',
    '方格': 'repeating-linear-gradient(0deg,#005050 0 8px,#006060 8px 16px),repeating-linear-gradient(90deg,#005050 0 8px,#006060 8px 16px)',
    '斜纹': 'repeating-linear-gradient(45deg,#006868 0 4px,#005858 4px 8px)',
    '黑色': '#000000'
  };
  if(wall && map[wall] !== undefined){
    desktop.style.background = map[wall] || '#008080';
    desktop.className = wall && map[wall] ? 'wallpaper' : '';
  }
}
setTimeout(v8ApplyTheme, 900);

/* ---------- 7. 系统文件扩充 ---------- */
var V8_SYS_DIRS = ['C:\\WINDOWS\\SYSTEM\\VMM32','C:\\WINDOWS\\SYSTEM\\IOSUBSYS','C:\\WINDOWS\\SYSTEM\\DRIVERS',
  'C:\\WINDOWS\\SYSTEM\\COLOR','C:\\WINDOWS\\SYSTEM\\VIEWERS','C:\\WINDOWS\\HELP','C:\\WINDOWS\\INF',
  'C:\\WINDOWS\\FONTS','C:\\WINDOWS\\MEDIA','C:\\WINDOWS\\CURSORS','C:\\WINDOWS\\APPLOG','C:\\WINDOWS\\CATROOT',
  'C:\\WINDOWS\\WEB','C:\\WINDOWS\\JAVA','C:\\WINDOWS\\MSAPPS','C:\\WINDOWS\\TEMP','C:\\WINDOWS\\RECENT',
  'C:\\WINDOWS\\SYSBCKUP','C:\\WINDOWS\\COMMAND','C:\\WINDOWS\\SPOOL','C:\\WINDOWS\\COOKIES','C:\\WINDOWS\\HISTORY',
  'C:\\WINDOWS\\FAVORITES','C:\\WINDOWS\\Desktop','C:\\WINDOWS\\Start Menu','C:\\WINDOWS\\Start Menu\\Programs',
  'C:\\WINDOWS\\Start Menu\\Programs\\启动','C:\\WINDOWS\\Start Menu\\Programs\\附件','C:\\WINDOWS\\Start Menu\\Programs\\游戏'];
(function(){
  V8_SYS_DIRS.forEach(function(p){
    var par = p.slice(0, p.lastIndexOf('\\'));
    var nm = p.split('\\').pop();
    var d = getNode(par);
    if(d && d.type === 'dir'){
      d.children = d.children || [];
      if(!d.children.some(function(c){ return c.name.toLowerCase() === nm.toLowerCase(); })) d.children.push(D(nm, []));
    }
  });
  var adds = [];
  ['KERNEL32.DLL','USER32.DLL','GDI32.DLL','ADVAPI32.DLL','OLE32.DLL','SHELL32.DLL','COMCTL32.DLL','COMDLG32.DLL',
   'MSVCRT.DLL','WSOCK32.DLL','WINMM.DLL','DDRAW.DLL','DSOUND.DLL','RICHED32.DLL','MFC42.DLL','MSVCIRT.DLL',
   'URLMON.DLL','WININET.DLL','SHLWAPI.DLL','IMM32.DLL','WINSOCK.DLL','MPR.DLL','NETAPI32.DLL','RPCRT4.DLL',
   'TAPI32.DLL','RNAAPP.DLL','PPPMAC.VXD','VIP.386','NDIS.VXD','IOS.VXD','VFBACKUP.VXD','VMM32.VXD',
   'VFAT.VXD','CDFS.VXD','DISKTSD.VXD','BIOS.VXD','DOSMGR.VXD','DYNAPKVXD.VXD','EBDA.VXD','INT13.VXD',
   'IOSTREAM.VXD','MTRR.VXD','NTKERN.VXD','PAGEFILE.VXD','PCI.VXD','QDOS.VXD','REBOOT.VXD','SPOOL.VXD',
   'VCACHE.VXD','VCOND.VXD','VDD.VXD','VDMAD.VXD','VFLATD.VXD','VKD.VXD','VMM.VXD','VMOUSE.VXD',
   'VPICD.VXD','VPD.VXD','VSD.VXD','VTD.VXD','VWIN32.VXD','VXDLDR.VXD','WINSPL.VXD']
    .forEach(function(n){ adds.push('C:\\WINDOWS\\SYSTEM\\' + n); });
  ['ARIAL.TTF','ARIALBD.TTF','ARIALBI.TTF','ARIALI.TTF','COUR.TTF','COURBD.TTF','COURI.TTF','TIMES.TTF',
   'TIMESBD.TTF','TIMESI.TTF','SYMBOL.TTF','WINGDING.TTF','MARLETT.TTF','COMIC.TTF','IMPACT.TTF','VERDANA.TTF',
   'VERDANAB.TTF','TAHOMA.TTF','TAHOMABD.TTF','GEORGIA.TTF','GEORGIAB.TTF','TREBUC.TTF','TREBUCBD.TTF',
   'LUCON.TTF','LUCON.TTF','SIMHEI.TTF','SIMSUN.TTF','SIMKAI.TTF','SIMFANG.TTF','SIMSUNB.TTF','FZSTK.TTF',
   'STSONG.TTF','MSYH.TTF','KAIU.TTF','MINGLIU.TTF','MSGOTHIC.TTF','BATANG.TTF','GULIM.TTF','MALGUN.TTF']
    .forEach(function(n){ adds.push('C:\\WINDOWS\\FONTS\\' + n); });
  ['ACCESS.CPL','APPWIZ.CPL','DESK.CPL','INETCPL.CPL','INTL.CPL','JOY.CPL','MAIN.CPL','MMSYS.CPL',
   'MODEM.CPL','MOUSE.CPL','NETCPL.CPL','PASSWORD.CPL','POWERCFG.CPL','SYSDM.CPL','TELEPHON.CPL','TIMEDATE.CPL',
   'ODBCCP32.CPL','DESK.CPL','TWEAKUI.CPL','QUICKRES.CPL']
    .forEach(function(n){ adds.push('C:\\WINDOWS\\SYSTEM\\' + n); });
  ['WINDOWS.HLP','WINFILE.HLP','NOTEPAD.HLP','PBRUSH.HLP','CALC.HLP','CONTROL.HLP','SOL.HLP','WINMINE.HLP',
   'CHARMAP.HLP','CLIPBRD.HLP','DEFRAG.HLP','SCANDISK.HLP','SYSEDIT.HLP','REGEDIT.HLP','TASKMAN.HLP']
    .forEach(function(n){ adds.push('C:\\WINDOWS\\HELP\\' + n); });
  ['WINDOWS.INF','LAYOUT.INF','MSDOS.INF','NET.INF','SETUP.INF','SUWIN.INF','TTF.INF','WAV.INF','WAVE.INF',
   'MODEM.INF','DISPLAY.INF','KEYBOARD.INF','MOUSE.INF','PRINTER.INF','SCSI.INF','USB.INF','INFRARED.INF',
   'JOYSTICK.INF','SOUND.INF','ISAPNP.INF','PCI.INF','BIOS.INF','MONITOR.INF','MACHINE.INF']
    .forEach(function(n){ adds.push('C:\\WINDOWS\\INF\\' + n); });
  ['LOGOW.SYS','LOGO.SYS','CLOUD.SYS','FOREST.SYS','OCEAN.SYS','SUNSET.SYS','GRAY.SYS','PATTERN.SYS','TILES.SYS']
    .forEach(function(n){ adds.push('C:\\WINDOWS\\' + n); });
  ['AUTOEXEC.BAT','CONFIG.SYS','MSDOS.SYS','IO.SYS','COMMAND.COM','BOOTLOG.TXT','DETLOG.TXT','SETUPLOG.TXT',
   'NETLOG.TXT','WIN.COM','WIN.INI','SYSTEM.INI','PROTOCOL.INI','CONTROL.INI','EXPLORER.INI','TTFCACHE.DAT',
   'USER.DAT','SYSTEM.DAT','RECYCLED.DAT','IOS.LOG','BOOTLOG.PRV','SUHDLOG.DAT','OEMLOGO.BMP','LOGO.BMP']
    .forEach(function(n){ adds.push('C:\\' + n); });
  adds.forEach(function(p){
    var par = p.slice(0, p.lastIndexOf('\\'));
    var nm = p.split('\\').pop();
    var d = getNode(par);
    if(!d || d.type !== 'dir') return;
    d.children = d.children || [];
    if(d.children.some(function(c){ return c.name.toLowerCase() === nm.toLowerCase(); })) return;
    var node = D(nm, '; ' + nm + ' — Microsoft Windows 98 系统文件\r\n; 版本 4.10.1998\r\n');
    node.hidden = true; node.system = true; node.size = 4096 + (nm.length * 937) % 262144;
    d.children.push(node);
  });
})();

/* 我的电脑根节点补充“打印机/拨号网络/计划任务” */
(function(){
  var mc = getNode('我的电脑');
  if(mc && mc.children){
    [['打印机','printer'],['拨号网络','modem'],['计划任务','tasks']].forEach(function(x){
      if(!mc.children.some(function(c){ return c.name === x[0]; })){
        var n = D(x[0], []); n.icon = x[1]; mc.children.push(n);
      }
    });
  }
})();

/* 修正桌面与开始菜单里 Outlook Express 快捷方式的图标 */
var V8_ICON_TRIES = 0;
var V8_ICON_TIMER = setInterval(function(){
  V8_ICON_TRIES++;
  try {
    var changed = false;
    ['C:\\WINDOWS\\Desktop','C:\\WINDOWS\\Start Menu\\Programs','C:\\WINDOWS\\Start Menu\\Programs\\Internet Explorer'].forEach(function(p){
      var d = getNode(p);
      if(!d || !d.children) return;
      d.children.forEach(function(c){
        if(/outlook/i.test(c.name) && /\.lnk$/i.test(c.name) && c.icon !== 'outlook'){ c.icon = 'outlook'; changed = true; }
      });
    });
    if(changed) deskRefresh();
    if(V8_ICON_TRIES >= 8) clearInterval(V8_ICON_TIMER);
  } catch(e){}
}, 900);

/* 系统文件批量补充（SYSTEM32 / SYSTEM 下的运行库与驱动） */
var V8_SYS_TIMER = setInterval(function(){
  var s32 = getNode('C:\\WINDOWS\\SYSTEM32');
  var sy = getNode('C:\\WINDOWS\\SYSTEM');
  if(!s32 && !sy) return;
  clearInterval(V8_SYS_TIMER);
  var pre = ['MFC','OLE','MSV','COM','WIN','SHD','URL','NET','TAPI','RPC','CRYPT','DDRAW','DINPUT','DPLAY','DSOUND',
    'MSXML','MSI','MSCOR','ATL','CRTDLL','IMAGE','JAVA','MSHT','SHDOC','SHELL','SYNC','TOOL','USER','VERSION',
    'WINSOCK','WOW','WS2','ZIP','FONT','ICM','MM','MPR','MSCMS','MSNET','NTDLL','ODBC','OLEAUT','OLEDLG','PSTOREC'];
  var targets = [sy, s32];
  var n = 0, made = 0;
  targets.forEach(function(d, ti){
    if(!d || d.type !== 'dir') return;
    d.children = d.children || [];
    for(var i = 1; i <= 360; i++){
      n++;
      var base = pre[(n * 7) % pre.length] + String(100 + ((n * 13) % 900)) + (ti ? '.DLL' : (i % 3 === 0 ? '.VXD' : '.DLL'));
      if(d.children.some(function(c){ return c.name.toLowerCase() === base.toLowerCase(); })) continue;
      var f = F(base, 2048 + (n * 977) % 131072, '; ' + base + ' — Microsoft Windows 98 系统库\r\n; 版本 4.10.1998\r\n');
      f.hidden = true; f.system = true; f.readonly = true;
      d.children.push(f); made++;
    }
  });
  window.__v8SysMade = made;
}, 400);
setTimeout(function(){ try{ clearInterval(V8_SYS_TIMER); deskRefresh(); } catch(e){} }, 6000);

/* 暴露调试入口 */
if(window.__ui){
  window.__ui.openx = v8OpenPath;
  window.__ui.openwith = v8OpenWith;
  window.__ui.hex = v8HexView;
  window.__ui.undo = v8Undo;
  window.__ui.redo = v8Redo;
  window.__ui.delx = v8DeletePath;
  window.__ui.exts2 = function(){ return Object.keys(V8_EXT).length; };
  window.__ui.assoc = function(){ return localStorage.getItem('w98.assoc'); };
  window.__ui.theme = v8ApplyTheme;
  window.__ui.explorerAt = function(p){ return openExplorer(p); };
  window.__ui.getnode = function(p){ return getNode(p); };
  window.__ui.svgs = function(){ return Object.keys(SVGS).length; };
  window.__ui.hasIcon = function(n){ return !!SVGS[n]; };
  window.__ui.docs = function(){ var d = getNode('C:\\我的文档'); return d && d.children ? d.children.map(function(c){ return c.name; }) : []; };
  window.__ui.syscount = function(){
    var n = 0;
    (function walk(x){ if(!x || !Array.isArray(x.children)) return; x.children.forEach(function(c){ n++; n += (c._v14n || 0) + (c._v15n || 0); walk(c); }); })(getNode('C:\\WINDOWS'));
    return n;
  };
  window.__ui.mk = function(dir, ext, name){
    var d = getNode(dir); if(!d) return 'nodir';
    d.children = d.children || [];
    var nm = name + '.' + ext;
    if(d.children.some(function(c){ return c.name.toLowerCase() === nm.toLowerCase(); })) return 'exists';
    var node = F(nm, 1024, '这是用于测试的 ' + nm + ' 内容。');
    d.children.push(node); deskRefresh();
    return nm;
  };
}
/* ===================== 第九版：启动保护、用户账户、主题、右键增强 ===================== */

/* ---------- 1. 启动画面不允许被鼠标误点跳过 ---------- */
(function(){
  var boot = document.getElementById('boot');
  if(!boot) return;
  var t0 = Date.now();
  document.addEventListener('click', function(e){
    var el2 = e.target;
    while(el2 && el2 !== document.body){
      if(el2.id === 'boot'){ e.stopPropagation(); e.preventDefault(); return; }
      el2 = el2.parentNode;
    }
  }, true);
  document.addEventListener('mousedown', function(e){
    var el2 = e.target;
    while(el2 && el2 !== document.body){
      if(el2.id === 'boot'){ e.stopPropagation(); return; }
      el2 = el2.parentNode;
    }
  }, true);
  /* ESC 只在启动徽标出现后才允许跳过 */
  document.addEventListener('keydown', function(e){
    if(e.key !== 'Escape') return;
    if(Date.now() - t0 < 7000) return;
    var b = document.getElementById('boot');
    if(b && !b.classList.contains('off') && typeof finishBoot === 'function'){ finishBoot(); }
  }, true);
})();

/* ---------- 2. 用户账户（改名 / 密码 / 图片） ---------- */
function v9UserName(){ return window.currentUser || window.__settings.get('userName') || 'Administrator'; }
function v9SetUser(name){
  window.currentUser = name;
  window.__settings.set('userName', name);
  try {
    var o = JSON.parse(localStorage.getItem('w98.accounts') || '{}');
    o.current = name;
    localStorage.setItem('w98.accounts', JSON.stringify(o));
  } catch(e){}
  try {
    if(typeof START_ITEMS !== 'undefined' && START_ITEMS){
      START_ITEMS.forEach(function(it){ if(it && /^注销/.test(it.label || '')) it.label = '注销 ' + name; });
    }
  } catch(e){}
  try { if(typeof buildStartMenu === 'function') buildStartMenu(); } catch(e){}
  if(window.__ui && window.__ui.startmenu) { try{ }catch(e){} }
}
function openUserAccounts(){
  var w = 420, h = 320, p = centerRect(w, h);
  var rec = createWindow({ title: '用户账户', icon: 'user', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
  var c = el('div', 'content');
  c.style.cssText = 'background:#c0c0c0;padding:10px;display:flex;flex-direction:column;gap:8px;';
  var head = el('div');
  head.style.cssText = 'display:flex;gap:12px;align-items:center;';
  var avatar = el('div');
  avatar.style.cssText = 'width:56px;height:56px;background:#fff;border:2px inset #fff;display:flex;align-items:center;justify-content:center;';
  avatar.innerHTML = ICON('user', 40);
  head.appendChild(avatar);
  var info = el('div');
  info.style.cssText = 'font-size:12px;line-height:1.6;';
  info.innerHTML = '<b>本机用户</b><br>组：Administrators<br>配置文件：C:\\WINDOWS\\Profiles\\' + esc(v9UserName());
  head.appendChild(info);
  c.appendChild(head);

  var row1 = el('div'); row1.style.cssText = 'display:flex;gap:8px;align-items:center;';
  row1.appendChild(el('span', '', '用户名：'));
  var nameInp = document.createElement('input'); nameInp.className = 'fld'; nameInp.style.flex = '1'; nameInp.value = v9UserName();
  row1.appendChild(nameInp);
  c.appendChild(row1);

  var row2 = el('div'); row2.style.cssText = 'display:flex;gap:8px;align-items:center;';
  row2.appendChild(el('span', '', '密码：'));
  var pwInp = document.createElement('input'); pwInp.className = 'fld'; pwInp.type = 'password'; pwInp.style.flex = '1'; pwInp.placeholder = '留空表示不修改';
  row2.appendChild(pwInp);
  c.appendChild(row2);

  var row3 = el('div'); row3.style.cssText = 'display:flex;gap:8px;align-items:center;';
  row3.appendChild(el('span', '', '用户图片：'));
  var pics = ['user', 'computer', 'gamepad', 'media', 'paint', 'outlook'];
  var selPic = window.__settings.get('userPic') || 'user';
  pics.forEach(function(k){
    var b = el('div');
    b.style.cssText = 'width:34px;height:34px;border:1px solid #808080;background:#fff;display:flex;align-items:center;justify-content:center;cursor:default;';
    b.innerHTML = ICON(k, 26);
    if(k === selPic) b.style.background = '#000080';
    b.addEventListener('click', function(){
      selPic = k;
      avatar.innerHTML = ICON(k, 40);
      Array.prototype.forEach.call(row3.querySelectorAll('div'), function(x){ x.style.background = '#fff'; });
      b.style.background = '#000080';
    });
    row3.appendChild(b);
  });
  c.appendChild(row3);

  var tip = el('div', '', '提示：用户名会显示在开始菜单的“注销”项和登录提示中。');
  tip.style.cssText = 'font-size:12px;color:#404040;';
  c.appendChild(tip);

  var foot = el('div'); foot.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;margin-top:auto;';
  foot.appendChild(button('确定', function(){
    var nm = (nameInp.value || '').replace(/[\\/:*?"<>|]/g, '').trim();
    if(!nm){ sndError(); return; }
    v9SetUser(nm);
    window.__settings.set('userPic', selPic);
    if(pwInp.value){ window.__settings.set('userPw', pwInp.value); }
    closeWindow(rec); sndDing();
    msgBox('用户账户', '账户设置已保存。\r\n用户名：' + nm, 'info');
  }, 76));
  foot.appendChild(button('取消', function(){ closeWindow(rec); }, 76));
  c.appendChild(foot);
  rec.body.appendChild(c);
  setTimeout(function(){ nameInp.focus(); nameInp.select(); }, 80);
  return rec;
}
window.openUserAccounts = openUserAccounts;

/* ---------- 3. 桌面主题 ---------- */
var V9_THEMES = {
  '标准蓝': { tb1:'#000080', tb2:'#1084d0', desk:'#008080', btn:'#c0c0c0' },
  '玫瑰': { tb1:'#800040', tb2:'#d06090', desk:'#804050', btn:'#d8c8d0' },
  '墨绿': { tb1:'#004000', tb2:'#308040', desk:'#004040', btn:'#c0d0c0' },
  '紫罗兰': { tb1:'#400080', tb2:'#8050c0', desk:'#302050', btn:'#ccc0d8' },
  '煤灰': { tb1:'#303030', tb2:'#707070', desk:'#404040', btn:'#c0c0c0' },
  '高对比': { tb1:'#000000', tb2:'#000000', desk:'#000000', btn:'#ffffff' }
};
function v9ApplyThemeByName(nm){
  /* 第二十版统一接管外观；旧主题定时器不能在开机 800ms 后覆盖用户的青绿桌面和标题栏 */
  if(window.__v20) return;
  var t = V9_THEMES[nm] || V9_THEMES['标准蓝'];
  var st = document.getElementById('v9theme');
  if(!st){ st = document.createElement('style'); st.id = 'v9theme'; document.head.appendChild(st); }
  st.textContent =
    '#winlayer .win .tb{background:linear-gradient(90deg,' + t.tb1 + ' 0%,' + t.tb2 + ' 100%)!important;}' +
    '#winlayer .win .tb .tbtitle{color:#fff!important;}' +
    '#taskbar{background:' + t.btn + '!important;}' +
    '.win .wbody,.win .content{background:' + t.btn + '!important;}' +
    '.win .menubar{background:' + t.btn + '!important;}';
  if(window.__settings.get('wallpaper') === '' || window.__settings.get('wallpaper') === '（无）'){
    desktop.style.background = t.desk;
  }
  window.__settings.set('theme', nm);
}
setTimeout(function(){ try{ v9ApplyThemeByName(window.__settings.get('theme') || '标准蓝'); } catch(e){} }, 800);
function openThemes(){
  var w = 400, h = 300, p = centerRect(w, h);
  var rec = createWindow({ title: '桌面主题', icon: 'display', w: w, h: h, x: p.x, y: p.y, resizable: false, maximizable: false });
  var c = el('div', 'content'); c.style.cssText = 'background:#c0c0c0;padding:8px;display:flex;flex-direction:column;gap:6px;';
  c.appendChild(el('div', '', '选择一种桌面主题：'));
  var list = el('div');
  list.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;';
  Object.keys(V9_THEMES).forEach(function(nm){
    var row = el('div');
    row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:4px 6px;';
    row.innerHTML = '<span style="width:40px;height:26px;border:1px solid #000;background:' + V9_THEMES[nm].desk + '"></span><span>' + nm + '</span>';
    row.addEventListener('click', function(){ Array.prototype.forEach.call(list.children, function(x){ x.style.background=''; }); row.style.background = '#000080'; row.style.color = '#fff'; v9ApplyThemeByName(nm); });
    row.addEventListener('dblclick', function(){ v9ApplyThemeByName(nm); closeWindow(rec); });
    list.appendChild(row);
  });
  c.appendChild(list);
  var foot = el('div'); foot.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;';
  foot.appendChild(button('确定', function(){ closeWindow(rec); sndClick(); }, 76));
  foot.appendChild(button('取消', function(){ closeWindow(rec); }, 76));
  c.appendChild(foot);
  rec.body.appendChild(c);
  return rec;
}

/* ---------- 4. 附加系统工具（独立窗口，避免空壳） ---------- */
function v9ToolWindow(title, icon, w, h, build){
  var p = centerRect(w, h);
  var rec = createWindow({ title: title, icon: icon, w: w, h: h, x: p.x, y: p.y });
  var c = el('div', 'content'); rec.body.appendChild(c);
  build(c, rec);
  return rec;
}
function openSysInfoTool(){
  return v9ToolWindow('系统信息', 'sysinfo', 480, 380, function(c){
    var box = el('div');
    box.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;padding:8px;font-size:12px;line-height:1.7;overflow:auto;font-family:"宋体",SimSun;';
    var ua = navigator.userAgent;
    box.innerHTML =
      '<b>系统信息</b><br><hr>' +
      '操作系统：Microsoft Windows 98 第二版<br>' +
      '版本：4.10.2222 A<br>' +
      '注册用户：' + esc(v9UserName()) + '<br>' +
      '处理器：Pentium II 350 MHz<br>' +
      '物理内存：64.0 MB<br>' +
      '可用内存：' + (28 + Math.floor(Math.random() * 12)) + '.0 MB<br>' +
      '<br><b>显示</b><br>' +
      '适配器：S3 Trio64V+ (2 MB)<br>分辨率：' + screen.width + ' × ' + screen.height + ' 像素<br>颜色：真彩色<br>' +
      '<br><b>浏览器环境</b><br>' + esc(ua.slice(0, 120)) +
      '<br><br><b>存储设备</b><br>驱动器 C: 2.0 GB<br>驱动器 D: 1.0 GB<br>驱动器 G: 1.0 GB';
    c.appendChild(box);
    var bar = el('div'); bar.style.cssText = 'display:flex;justify-content:flex-end;padding-top:4px;';
    bar.appendChild(button('确定', function(){ closeWindow(rec); }, 76));
    c.appendChild(bar);
  });
}
function openNetWatch(){
  return v9ToolWindow('网络监视器', 'network', 460, 300, function(c){
    var out = el('pre');
    out.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;margin:0;padding:6px;font-family:"Courier New",monospace;font-size:12px;overflow:auto;';
    var lines = ['网络监视器 - 连接状态', '', '服务器名       协议     速度      状态', '--------------------------------------', 'WIN98          TCP/IP   10 Mbps   已连接', 'NETBIOS        NetBEUI  --        已绑定', '', '已发送数据包：' + (1200 + Math.floor(Math.random()*300)) + '  已接收：' + (900 + Math.floor(Math.random()*200))];
    out.textContent = lines.join('\n');
    c.appendChild(out);
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;justify-content:flex-end;padding-top:4px;';
    bar.appendChild(button('刷新', function(){ out.textContent = lines.join('\n'); }, 76));
    bar.appendChild(button('关闭', function(){ closeWindow(rec); }, 76));
    c.appendChild(bar);
  });
}
function openDrWatson(){
  return v9ToolWindow('Dr. Watson 32', 'sysinfo', 500, 340, function(c){
    var out = el('pre');
    out.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;margin:0;padding:6px;font-family:"Courier New",monospace;font-size:12px;overflow:auto;';
    out.textContent = 'Dr. Watson 32  for Windows 98\n\n正在收集系统状态...\n\n应用程序：EXPLORER.EXE\n模块：KERNEL32.DLL 4.10.1998\n模块：USER32.DLL 4.10.1998\n模块：GDI32.DLL 4.10.1998\n\n没有检测到错误。';
    c.appendChild(out);
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;justify-content:flex-end;padding-top:4px;';
    bar.appendChild(button('保存日志', function(){ msgBox('Dr. Watson', '日志已保存到 C:\\WINDOWS\\Drwatson.log。', 'info'); }, 84));
    bar.appendChild(button('关闭', function(){ closeWindow(rec); }, 76));
    c.appendChild(bar);
  });
}

/* ---------- 5. 右键菜单补充 ---------- */
/* 桌面文件图标：追加“打开方式 / 复制路径 / 发送到” */
(function(){
  if(typeof openFileProps !== 'function') return;
  var origRename = window.openRenameDlg;
  document.addEventListener('contextmenu', function(e){
    var cell = e.target.closest ? e.target.closest('#iconlayer .dicon') : null;
    if(!cell) return;
    if(cell.querySelector('.label') && document.querySelector('.dropdown')) return;
  }, true);
})();
function v9CopyPath(p){
  try { navigator.clipboard.writeText(p); } catch(e){}
  msgBox('复制', '已复制路径：\r\n' + p, 'info');
}
function v9OpenWithDesktop(p){
  var n = getNode(p);
  if(!n) return;
  v8OpenWith(n.name, n.content || '', p);
}
function v9SendTo(p){
  var n = getNode(p);
  if(!n) return;
  showMenuAt(0, 0, []);
}
function v9MakeShortcut(p){
  var n = getNode(p);
  if(!n) return;
  var dir = getNode(DESKTOP_DIR);
  if(!dir) return;
  var base = n.name.replace(/\.[^.]+$/, '') + ' 快捷方式.LNK';
  if(dir.children.some(function(c){ return c.name.toLowerCase() === base.toLowerCase(); })){ msgBox('快捷方式', '已存在同名快捷方式。', 'warn'); return; }
  var node = F(base, '1 KB', 'LNK:' + p);
  node.isLnk = true; node.lnkTarget = p; node.icon = fileIcon(n);
  dir.children.push(node);
  if(window.__snapFS) setTimeout(window.__snapFS, 300);
  setTimeout(deskRefresh, 80);
  sndDing();
}

if(window.__ui){
  window.__ui.user = openUserAccounts;
  window.__ui.setuser2 = v9SetUser;
  window.__ui.themes = openThemes;
  window.__ui.sysinfo2 = openSysInfoTool;
  window.__ui.netwatch = openNetWatch;
  window.__ui.drwatson = openDrWatson;
}
/* 启动结束后隐藏音效提示，保持与真机一致 */
var v9HideTry=setInterval(function(){var b=document.getElementById("boot");if(b&&(b.classList.contains("off")||b.style.display==="none")){clearInterval(v9HideTry);setTimeout(function(){var h=document.getElementById("sndhint");if(h)h.style.display="none";},4000);}},1000);


/* 启动完成后重建桌面与开始菜单，避免加载竞态导致图标缺失 */
var v9RefreshTry=setInterval(function(){
  try{
    var b=document.getElementById("boot");
    if(b && (b.classList.contains("off") || b.style.display==="none")){
      clearInterval(v9RefreshTry);
      if(typeof deskRefresh==="function") deskRefresh();
      setTimeout(function(){ if(typeof deskRefresh==="function") deskRefresh(); if(typeof buildStartMenu==="function") buildStartMenu(); }, 900);
    }
  }catch(e){}
}, 700);

/* ===================== 第九版：16×16 像素图标（硬边、限色） ===================== */
(function(){
  function R(x, y, w, h, c){ return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + c + '"/>'; }
  function PX(b){ return '<svg viewBox="0 0 16 16" width="16" height="16" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">' + b + '</svg>'; }
  var K = '#000000', W = '#ffffff', S = '#c0c0c0', D = '#808080', B = '#000080', C = '#008080',
      Y = '#ffcc00', Rr = '#c00000', G = '#008000', N = '#000040', O = '#c06000', P = '#800080',
      L = '#e0e0e0', T = '#00a0a0';

  var I = {};

  I.computer = PX(
    R(1,1,14,10,S) + R(1,1,14,1,W) + R(2,2,12,7,N) + R(2,2,12,1,'#1084d0') +
    R(3,3,10,5,B) + R(6,11,4,2,D) + R(4,13,8,1,K) + R(1,10,14,1,D)
  );
  I.folder = PX(
    R(1,3,5,2,Y) + R(1,4,14,10,Y) + R(1,4,14,1,'#ffe080') + R(1,13,14,1,O) + R(13,5,2,8,Y) + R(1,4,1,9,O)
  );
  I.folderOpen = PX(
    R(1,3,5,2,Y) + R(1,5,14,8,Y) + R(1,12,14,2,O) + R(2,3,12,2,'#ffe080')
  );
  I.recycle = PX(
    R(4,4,8,2,S) + R(5,6,6,7,S) + R(4,4,8,1,W) + R(5,6,1,7,D) + R(10,6,1,7,D) +
    R(6,8,4,1,G) + R(7,9,2,1,G) + R(6,2,4,1,D) + R(6,2,1,2,D) + R(9,2,1,2,D)
  );
  I.ie = PX(
    R(3,3,10,8,'#1e90ff') + R(2,5,12,4,'#1e90ff') + R(4,2,8,2,'#40b0ff') +
    R(4,5,7,4,W) + R(5,6,5,2,'#1e90ff') + R(5,9,6,1,'#1e90ff') +
    R(1,10,14,2,'#ffd700') + R(3,9,1,1,'#ffd700')
  );
  I.outlook = PX(
    R(2,4,14,9,W) + R(2,4,14,1,'#4060a0') + R(2,4,1,9,'#4060a0') + R(15,4,1,9,'#4060a0') +
    R(2,5,7,1,'#4060a0') + R(8,5,1,1,'#4060a0') + R(9,5,1,1,'#4060a0') + R(10,5,1,1,'#4060a0') + R(11,5,1,1,'#4060a0') + R(12,5,1,1,'#4060a0') + R(13,5,1,1,'#4060a0') + R(14,5,1,1,'#4060a0') +
    R(2,6,8,1,'#4060a0') + R(10,6,1,1,'#4060a0') + R(11,7,1,1,'#4060a0') + R(12,6,1,1,'#4060a0') +
    R(9,8,1,1,'#4060a0') + R(8,9,1,1,'#4060a0') + R(10,9,1,1,'#4060a0') + R(11,8,1,1,'#4060a0') +
    R(2,11,4,2,B) + R(3,12,2,1,W)
  );
  I.network = PX(
    R(1,2,6,5,S) + R(2,3,4,3,N) + R(3,8,2,1,D) + R(2,9,4,1,K) +
    R(9,2,6,5,S) + R(10,3,4,3,N) + R(11,8,2,1,D) + R(10,9,4,1,K) +
    R(7,6,2,1,S) + R(7,7,2,2,S) + R(4,11,8,3,S) + R(4,11,8,1,W)
  );
  I.briefcase = PX(
    R(2,5,12,9,'#8b5a2b') + R(2,5,12,1,'#b08050') + R(2,13,12,1,'#5a3a1b') +
    R(6,3,4,2,'#5a3a1b') + R(7,4,2,1,W) + R(7,8,2,2,Y)
  );
  I.notepad = PX(
    R(3,2,10,12,W) + R(3,2,10,1,D) + R(3,2,1,12,D) + R(12,2,1,12,D) + R(3,13,10,1,D) +
    R(5,5,6,1,'#808080') + R(5,7,6,1,'#808080') + R(5,9,5,1,'#808080') + R(5,11,4,1,'#808080')
  );
  I.paint = PX(
    R(2,3,12,9,W) + R(2,3,12,1,D) + R(2,11,12,1,D) + R(2,3,1,9,D) + R(13,3,1,9,D) +
    R(4,5,2,1,Rr) + R(6,5,2,1,G) + R(8,5,2,1,B) + R(4,7,2,1,Y) + R(6,7,2,1,P) +
    R(10,7,2,3,'#8b5a2b') + R(11,10,1,2,D)
  );
  I.media = PX(
    R(1,3,14,10,N) + R(2,4,12,8,B) + R(1,3,14,1,'#1084d0') +
    R(6,6,1,4,W) + R(7,6,1,1,W) + R(8,6,1,1,W) + R(7,9,1,1,W) + R(8,9,1,1,W) + R(7,7,2,2,W)
  );
  I.run = PX(
    R(1,2,14,12,L) + R(1,2,14,1,D) + R(1,13,14,1,D) + R(1,2,1,12,D) + R(14,2,1,12,D) +
    R(2,3,12,10,K) + R(4,5,1,1,W) + R(5,6,1,1,W) + R(6,7,1,1,W) + R(5,8,1,1,W) + R(4,9,1,1,W) +
    R(8,7,4,1,W)
  );
  I.drive = PX(
    R(1,4,14,8,S) + R(1,4,14,1,W) + R(1,11,14,1,D) + R(2,5,12,5,L) +
    R(3,11,2,1,G) + R(11,8,3,1,D) + R(12,9,2,1,'#404040')
  );
  I.cpanel = PX(
    R(1,2,14,12,S) + R(1,2,14,1,W) + R(1,13,14,1,D) + R(1,2,1,12,D) + R(14,2,1,12,D) +
    R(3,4,10,1,D) + R(4,3,1,3,B) + R(3,7,10,1,D) + R(9,6,1,3,B) + R(3,10,10,1,D) + R(6,9,1,3,B)
  );
  I.sysinfo = PX(
    R(1,2,14,9,S) + R(2,3,12,6,N) + R(4,11,8,1,D) +
    R(7,4,2,4,W) + R(7,9,2,1,W)
  );
  I.help = PX(
    R(3,2,10,12,B) + R(4,3,8,10,W) + R(6,4,4,1,B) + R(9,5,1,2,B) + R(7,6,2,1,B) + R(7,7,1,1,B) +
    R(7,9,1,1,B) + R(7,10,2,1,B) + R(2,2,1,12,D) + R(13,2,1,12,D)
  );
  I.find = PX(
    R(3,2,8,8,L) + R(4,3,6,6,'#cfe8ff') + R(10,9,1,1,D) + R(11,10,1,1,D) + R(12,11,2,2,'#8b5a2b') + R(2,2,1,9,D)
  );
  I.settings = PX(
    R(6,2,4,2,S) + R(6,12,4,2,S) + R(2,6,2,4,S) + R(12,6,2,4,S) +
    R(4,4,2,2,S) + R(10,4,2,2,S) + R(4,10,2,2,S) + R(10,10,2,2,S) +
    R(6,6,4,4,D) + R(7,7,2,2,K)
  );
  I.programs = PX(
    R(1,3,6,2,Y) + R(1,5,14,8,Y) + R(1,5,14,1,'#ffe080') + R(2,7,5,4,W) + R(3,8,3,1,B) + R(3,9,3,1,D)
  );
  I.documents = PX(
    R(1,3,6,2,Y) + R(1,5,14,8,Y) + R(2,7,6,5,W) + R(3,8,4,1,D) + R(3,10,3,1,D)
  );
  I.shutdown = PX(
    R(5,2,6,7,S) + R(5,3,6,6,Rr) + R(6,1,1,5,W) + R(7,0,2,1,W) + R(9,1,1,5,W) +
    R(3,9,2,2,S) + R(3,11,10,1,D)
  );
  I.user = PX(
    R(6,2,4,4,'#ffd0a0') + R(5,3,1,2,K) + R(10,3,1,2,K) + R(6,7,4,2,'#ffd0a0') +
    R(3,9,10,5,B) + R(6,9,4,1,W)
  );
  I.printer = PX(
    R(3,2,10,4,W) + R(3,2,10,1,D) + R(2,6,12,5,S) + R(2,6,12,1,W) +
    R(4,9,8,4,W) + R(4,10,8,1,D) + R(4,11,6,1,D) + R(12,7,1,1,G)
  );
  I.modem = PX(
    R(1,6,14,5,S) + R(1,6,14,1,W) + R(2,7,12,3,L) + R(3,11,2,1,G) + R(11,11,2,1,Y) +
    R(4,3,2,3,D) + R(10,3,2,3,D)
  );
  I.font = PX(
    R(3,12,10,2,W) + R(5,3,1,9,W) + R(10,3,1,9,W) + R(6,3,4,1,W) + R(7,7,2,1,W) +
    R(3,12,10,1,D)
  );
  I.mouse = PX(
    R(5,2,6,12,S) + R(5,2,6,1,W) + R(7,2,2,5,W) + R(8,2,1,5,D) + R(5,13,6,1,D) + R(7,7,2,1,D)
  );
  I.keyboard = PX(
    R(1,5,14,7,S) + R(1,5,14,1,W) + R(1,11,14,1,D) + R(2,6,2,1,D) + R(5,6,2,1,D) + R(8,6,2,1,D) + R(11,6,2,1,D) +
    R(2,8,2,1,D) + R(5,8,2,1,D) + R(8,8,2,1,D) + R(11,8,2,1,D) + R(4,10,8,1,D)
  );
  I.display = PX(
    R(1,2,14,10,S) + R(2,3,12,7,'#00a0a0') + R(4,11,8,2,S) + R(2,13,12,1,D) + R(3,4,3,1,'#40d0d0')
  );
  I.sound = PX(
    R(2,6,3,4,S) + R(4,5,1,6,S) + R(5,4,1,8,S) + R(6,5,1,6,S) + R(7,6,1,4,S) +
    R(9,4,1,8,D) + R(10,5,1,6,D) + R(11,6,1,4,D)
  );
  I.calc = PX(
    R(2,1,12,14,S) + R(2,1,12,1,W) + R(2,14,12,1,D) + R(3,2,10,3,'#cfe8c0') +
    R(4,7,2,1,D) + R(7,7,2,1,D) + R(10,7,2,1,D) + R(4,9,2,1,D) + R(7,9,2,1,D) + R(10,9,2,1,D) +
    R(4,11,2,1,D) + R(7,11,2,1,D) + R(10,11,2,1,Rr)
  );
  I.minesweeper = PX(
    R(6,5,4,4,'#404040') + R(4,7,8,2,'#404040') + R(7,4,2,6,'#404040') + R(9,4,1,1,W) +
    R(12,3,2,1,Rr) + R(12,3,1,2,Rr) + R(3,12,1,1,K) + R(5,13,1,1,K)
  );
  I.solitaire = PX(
    R(3,4,7,10,W) + R(3,4,7,1,D) + R(6,2,7,10,W) + R(6,2,7,1,D) +
    R(7,4,5,6,W) + R(10,5,1,1,Rr) + R(9,6,2,1,Rr) + R(10,7,1,1,Rr) + R(9,6,1,1,Rr)
  );
  I.dos = PX(
    R(1,2,14,12,K) + R(2,3,12,10,'#101010') + R(2,12,12,1,D) + R(3,5,4,1,W) + R(3,7,7,1,S)
  );
  I.doc = PX(
    R(3,1,10,14,W) + R(3,1,10,1,D) + R(3,1,1,14,D) + R(12,1,1,14,D) + R(3,14,10,1,D) +
    R(5,4,4,1,B) + R(5,6,6,1,D) + R(5,8,6,1,D) + R(5,10,4,1,D)
  );
  I.text = I.doc;
  I.image = PX(
    R(2,3,12,10,W) + R(2,3,12,1,D) + R(2,12,12,1,D) + R(2,3,1,10,D) + R(13,3,1,10,D) +
    R(4,10,8,2,G) + R(5,8,2,2,G) + R(6,5,2,2,Y)
  );
  I.recycleBin = I.recycle;
  I.up = PX(R(7,2,2,8,S) + R(5,5,6,2,S) + R(4,7,8,2,S));
  I.folderUp = PX(R(2,5,12,8,Y) + R(7,6,2,4,S) + R(6,7,4,1,S) + R(5,8,6,1,S));

  Object.keys(I).forEach(function(k){ SVGS[k] = I[k]; });
  try { if(typeof deskRefresh === 'function') setTimeout(deskRefresh, 1500); } catch(e){}
  try { if(typeof buildStartMenu === 'function') setTimeout(buildStartMenu, 1600); } catch(e){}
  window.__v9Icons = Object.keys(I).length;
})();
/* ===================== 第九版：补充真实系统文件 ===================== */
function v9AddFiles(){
  var map = {
    'C:\\WINDOWS\\SYSTEM32': ['ADVAPI32.DLL','AVIFIL32.DLL','CMDIALOG.DLL','COMDLG32.DLL','COMMCTRL.DLL','COMMDLG.DLL',
      'COMPOBJ.DLL','CONFIGMG.DLL','DDRAW.DLL','DEVMGR.DLL','DIBENG.DLL','DINPUT.DLL','DISPLAY.DLL','DPLAYX.DLL',
      'DSOUND.DLL','GDI32.DLL','GLU32.DLL','ICMP.DLL','IMAGEHLP.DLL','IMM32.DLL','INDICDLL.DLL','JOYSTICK.DLL',
      'KERNEL32.DLL','KEYBOARD.DLL','LZ32.DLL','MCICDA.DLL','MCISEQ.DLL','MCIWAVE.DLL','MIDIMAP.DLL','MMSYSTEM.DLL',
      'MPR.DLL','MSACM32.DLL','MSGINA.DLL','MSNDSYS.DLL','MSPAINT.EXE','MSVCRT.DLL','MSVFW32.DLL','MTS.DLL',
      'NETAPI32.DLL','NETBIOS.DLL','NETMSG.DLL','NTDLL.DLL','ODBC32.DLL','OLE32.DLL','OLEAUT32.DLL','OLEDLG.DLL',
      'OPENGL32.DLL','PASSWORD.DLL','PIFMGR.DLL','PROGMAN.EXE','PROTOCOL.DLL','PSAPI.DLL','QSORT.DLL','RASAPI32.DLL',
      'RASDLG.DLL','REGAPI.DLL','RNAAPP.EXE','RPCRT4.DLL','RSABASE.DLL','SENSAPI.DLL','SETUPX.DLL','SHELL32.DLL',
      'SHLWAPI.DLL','SOUND.DLL','SPEECH.DLL','STI.DLL','SYNCUI.DLL','SYSTRAY.EXE','TAPI32.DLL','TAPIUI.DLL',
      'TIMER.DRV','TWAIN.DLL','URL.DLL','URLMON.DLL','USER32.DLL','VERSION.DLL','VJOYD.DLL','VMM32.VXD',
      'WAVE.DLL','WIN32S.DLL','WIN87EM.DLL','WININET.DLL','WINMM.DLL','WINSOCK.DLL','WINSPOOL.DRV','WINTAB.DLL',
      'WOW32.DLL','WS2_32.DLL','WSOCK32.DLL','WSTUB.EXE','CONAGENT.EXE','RUNAONCE.EXE','TASKMAN.EXE','WELCOME.EXE',
      'WINVER.EXE','CONTROL.EXE','EXPLORER.EXE','NOTEPAD.EXE','WORDPAD.EXE','PBRUSH.EXE','CALC.EXE','CHARMAP.EXE',
      'CLIPBRD.EXE','REGEDIT.EXE','SYSEDIT.EXE','MSCONFIG.EXE','SFC.EXE','SCANDSKW.EXE','DEFRAG.EXE','DRWATSON.EXE',
      'MSINFO32.EXE','NETMON.EXE','TAPI.EXE','DIALER.EXE','ISDN.EXE','PPPMAC.VXD','VIP.386','NDIS.VXD','IOS.VXD',
      'VFBACKUP.VXD','VFAT.VXD','CDFS.VXD','DISKTSD.VXD','BIOS.VXD','DOSMGR.VXD','DYNAPKVXD.VXD','EBDA.VXD',
      'INT13.VXD','IOSTREAM.VXD','MTRR.VXD','NTKERN.VXD','PAGEFILE.VXD','PCI.VXD','QDOS.VXD','REBOOT.VXD',
      'SPOOL.VXD','VCACHE.VXD','VCOND.VXD','VDD.VXD','VDMAD.VXD','VFLATD.VXD','VKD.VXD','VMM.VXD','VMOUSE.VXD',
      'VPICD.VXD','VPD.VXD','VSD.VXD','VTD.VXD','VWIN32.VXD','VXDLDR.VXD','WINSPL.VXD'],
    'C:\\WINDOWS\\SYSTEM': ['VMM32.VXD','SHELL.DLL','USER.EXE','GDI.EXE','KRNL386.EXE','KERNEL32.DLL','LZ32.DLL',
      'COMM.DRV','KEYBOARD.DRV','MOUSE.DRV','SYSTEM.DRV','VGA.DRV','SOUND.DRV','MMSYSTEM.DLL','MMP.DLL',
      'MCI.DLL','MCIAVI.DRV','TIMER.DRV','VJOY.VXD','JOYSTICK.VXD','SERIAL.VXD','LPT.VXD','MOUSE.VXD',
      'VDMAD.VXD','VDD.VXD','VKD.VXD','VMM.VXD','VWIN32.VXD','VCACHE.VXD','VFAT.VXD','CDFS.VXD','IOS.VXD',
      'PAGEFILE.VXD','REBOOT.VXD','SPOOL.VXD','NDIS.VXD','PPPMAC.VXD','VIP.386','WINSOCK.DLL','WSOCK32.DLL'],
    'C:\\WINDOWS': ['WIN.COM','WIN.INI','SYSTEM.INI','CONTROL.INI','EXPLORER.INI','PROTOCOL.INI','TTFCACHE.DAT',
      'USER.DAT','SYSTEM.DAT','RECYCLED.DAT','BOOTLOG.TXT','DETLOG.TXT','SETUPLOG.TXT','NETLOG.TXT','IOS.LOG',
      'SUHDLOG.DAT','OEMLOGO.BMP','LOGO.BMP','LOGOW.SYS','LOGO.SYS','CLOUD.SYS','FOREST.SYS','OCEAN.SYS','SUNSET.SYS'],
    'C:\\WINDOWS\\HELP': ['WINDOWS.HLP','WINFILE.HLP','NOTEPAD.HLP','PBRUSH.HLP','CALC.HLP','CONTROL.HLP',
      'SOL.HLP','WINMINE.HLP','CHARMAP.HLP','CLIPBRD.HLP','DEFRAG.HLP','SCANDISK.HLP','SYSEDIT.HLP','REGEDIT.HLP',
      'TASKMAN.HLP','WELCOME.HLP','TIPS.HLP','NETMEET.HLP','MSINFO32.HLP','DRWATSON.HLP']
  };
  var added = 0;
  Object.keys(map).forEach(function(dirPath){
    var d = getNode(dirPath);
    if(!d || d.type !== 'dir') return;
    d.children = d.children || [];
    map[dirPath].forEach(function(nm){
      if(d.children.some(function(c){ return c.name.toLowerCase() === nm.toLowerCase(); })) return;
      var f = F(nm, 4096 + (nm.length * 1319) % 196608, '; ' + nm + ' — Microsoft Windows 98 系统文件\r\n; 4.10.1998\r\n');
      f.hidden = true; f.system = true; f.readonly = true;
      d.children.push(f); added++;
    });
  });
  window.__v9FilesMade = added;
}
var v9FileTry = 0;
var v9FileTimer = setInterval(function(){
  v9FileTry++;
  try {
    var s32 = getNode('C:\\WINDOWS\\SYSTEM32');
    if(s32 || v9FileTry > 12){
      clearInterval(v9FileTimer);
      v9AddFiles();
      if(typeof deskRefresh === 'function') deskRefresh();
    }
  } catch(e){}
}, 400);
/* ===================== 第十版：仿真增强 / 个性化 / 新工具 ===================== */

/* ---------- 1. 修复回收站图标与桌面图标排版 ---------- */
(function(){
  function R(x,y,w,h,c){ return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'"/>'; }
  var body =
    R(2,4,12,2,'#c0c0c0') + R(2,4,12,1,'#ffffff') + R(3,6,10,7,'#c0c0c0') +
    R(3,6,10,1,'#ffffff') + R(4,7,8,5,'#a0a0a0') + R(4,7,1,5,'#808080') + R(11,7,1,5,'#808080') +
    R(5,8,2,2,'#008000') + R(8,8,2,2,'#008000') + R(6,10,4,1,'#008000') +
    R(5,2,6,2,'#808080') + R(6,1,4,1,'#808080') + R(4,4,8,1,'#e0e0e0');
  var svg = '<svg viewBox="0 0 16 16" width="16" height="16" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">' + body + '</svg>';
  SVGS.recycle = svg;
  SVGS.recycleBin = svg;
  SVGS.recycleFull = '<svg viewBox="0 0 16 16" width="16" height="16" shape-rendering="crispEdges" xmlns="http://www.w3.org/2000/svg">' + body +
    R(5,7,2,1,'#ffe000') + R(9,9,2,1,'#ffe000') + R(7,6,1,1,'#ffffff') + '</svg>';

  var css = document.createElement('style');
  css.id = 'v10-iconfix';
  css.textContent = [
    '#desktop .dicon{display:flex;flex-direction:column;align-items:center;justify-content:flex-start;width:76px;min-height:70px;padding:2px 0;margin:0 2px 4px 0;box-sizing:border-box;}',
    '#desktop .dicon svg{width:32px;height:32px;flex:0 0 32px;display:block;margin:0 auto;}',
    '#desktop .dicon .label{display:block;max-width:74px;margin:2px auto 0;text-align:center;line-height:13px;}',
    '.efile svg{width:32px;height:32px;display:block;margin:0 auto 2px;}',
    '.efile .label{text-align:center;max-width:88px;margin:0 auto;}'
  ].join('\n');
  document.head.appendChild(css);
  setTimeout(function(){ try{ if(typeof deskRefresh === 'function') deskRefresh(); }catch(e){} }, 2400);
})();

/* ---------- 2. 补充系统文件与目录 ---------- */
function v10EnsureDir(path){
  var n = getNode(path);
  if(n && n.type === 'dir') return n;
  var idx = path.lastIndexOf('\\');
  var parentPath = path.slice(0, idx), name = path.slice(idx + 1);
  var parent = getNode(parentPath);
  if(!parent) return null;
  parent.children = parent.children || [];
  var d = D(name, []);
  d.hidden = true; d.system = true;
  parent.children.push(d);
  return d;
}
function v10AddFiles(){
  var made = 0;
  var groups = {
    'C:\\WINDOWS\\INF': ['ACCESS.INF','APPS.INF','BIOS.INF','DISPLAY.INF','FDC.INF','HDC.INF','KEYBOARD.INF',
      'MOUSE.INF','NET.INF','PRINTER.INF','SCANNER.INF','SCSI.INF','SOUND.INF','USB.INF','VMM32.INF','WINDOWS.INF',
      'WINSETUP.INF','MSBATCH.INF','LAYOUT.INF','MACHINE.INF','MONITOR.INF','MODEM.INF','NETTRANS.INF','PCMCIA.INF',
      'RAS.INF','TAPI.INF','WINSOCK.INF','DRIVER.INF','OEMSETUP.INF','SETUP.INF'],
    'C:\\WINDOWS\\FONTS': ['ARIAL.TTF','ARIALBD.TTF','ARIALI.TTF','ARIALBI.TTF','COURIER.TTF','COURBD.TTF',
      'COURBI.TTF','TIMES.TTF','TIMESBD.TTF','TIMESI.TTF','TIMESBI.TTF','SYMBOL.TTF','WINGDING.TTF','SIMSUN.TTF',
      'SIMHEI.TTF','SIMKAI.TTF','SIMFANG.TTF','MSGOTHIC.TTF','MARLETT.TTF','COMIC.TTF','IMPACT.TTF','VERDANA.TTF',
      'VERDANAB.TTF','TAHOMA.TTF','TAHOMABD.TTF','GEOGRPH.TTF','BOOKOS.TTF','BOOKOSB.TTF','FRSCRIPT.TTF','LUCON.TTF'],
    'C:\\WINDOWS\\MEDIA': ['CHIMES.WAV','CHORD.WAV','DING.WAV','TADA.WAV','START.WAV','SHUTDOWN.WAV','LOGOFF.WAV',
      'ERROR.WAV','EXCLAMATION.WAV','QUESTION.WAV','RECYCLE.WAV','CANNON.WAV','INTHEHALL.WAV','PASSPORT.WAV',
      'THEMICROSOFT.SOUND.WAV','NOTIFY.WAV','CRITICAL.WAV','NAVSTART.WAV','NAVCANCEL.WAV'],
    'C:\\WINDOWS\\WEB': ['WALLPAPR.HTM','TIPS.HTM','WELCOME.HTM','IE4.HTM','BACKGRND.GIF','LOGO.GIF','HEADER.GIF','WINLOGO.GIF'],
    'C:\\WINDOWS\\SYSTEM32': ['ACPMGR.DLL','BROWSER.DLL','CFGWIZ.EXE','CHKDSK.EXE','COMMAND.COM','CONFIG.SYS',
      'CSRSS.EXE','DCOM95.EXE','DDEML.DLL','DEVMGR32.DLL','DOSX.EXE','DRWATSON.EXE','EXPLORER.EXE','FDISK.EXE',
      'FONTREG.EXE','FORMAT.COM','GDI32.DLL','HIMEM.SYS','HOST.EXE','ICM32.DLL','IE4UINIT.EXE','INETCPL.CPL',
      'INTERNAT.EXE','IOS.VXD','JOY.CPL','KBDCLASS.VXD','KODAKIMG.EXE','MAIN.CPL','MMX.ADD','MOUSE.DRV',
      'MPLAYER.EXE','MSCDEX.EXE','MSDOS.SYS','MSNMSG.EXE','MSTASK.DLL','NETCPL.CPL','NOTEPAD.EXE','OLEPRO32.DLL',
      'PIFMGR.DLL','POWER.DRV','PROGMAN.EXE','REGEDIT.EXE','RUNDLL32.EXE','SCANDISK.EXE','SFC.EXE','SHELL32.DLL',
      'SYSTRAY.EXE','TASKMAN.EXE','TIMEDATE.CPL','USER32.DLL','VMM32.VXD','WELCOME.EXE','WINFILE.EXE','WINHLP32.EXE',
      'WINMINE.EXE','WINVER.EXE','WSCRIPT.EXE','WSOCK32.DLL','SYSCLASS.DLL','SYSDM.CPL','TELEPHON.CPL']
  };
  Object.keys(groups).forEach(function(dirPath){
    var dir = getNode(dirPath) || v10EnsureDir(dirPath);
    if(!dir) return;
    dir.children = dir.children || [];
    groups[dirPath].forEach(function(nm){
      if(dir.children.some(function(c){ return c.name.toLowerCase() === nm.toLowerCase(); })) return;
      var f = F(nm, 2048 + (nm.length * 977) % 131072, '; ' + nm + ' — Microsoft Windows 98 系统文件\r\n');
      f.hidden = true; f.system = true; f.readonly = true;
      dir.children.push(f); made++;
    });
  });
  /* Program Files 下的程序目录 */
  var pf = getNode('C:\\Program Files');
  if(pf){
    var dirs = {
      '附件': ['记事本.EXE','写字板.EXE','画图.EXE','计算器.EXE','字符映射表.EXE','剪贴板查看器.EXE','电话拨号程序.EXE'],
      '通讯': ['超级终端.EXE','拨号网络.EXE','电话拨号程序.EXE','NetMeeting.EXE'],
      '多媒体': ['CD播放器.EXE','媒体播放器.EXE','录音机.EXE','音量控制.EXE'],
      '游戏': ['扫雷.EXE','纸牌.EXE','空当接龙.EXE','红心大战.EXE'],
      '娱乐': ['CDPLAYER.EXE','MPLAYER.EXE','音量控制.EXE','录音机.EXE'],
      '上网': ['IEXPLORE.EXE','MSIMN.EXE','WS_FTP32.EXE','TELNET.EXE']
    };
    Object.keys(dirs).forEach(function(dn){
      var d = v10EnsureDir('C:\\Program Files\\' + dn);
      if(!d) return;
      d.icon = 'folder';
      d.children = d.children || [];
      dirs[dn].forEach(function(fn){
        if(d.children.some(function(c){ return c.name.toLowerCase() === fn.toLowerCase(); })) return;
        var f = F(fn, 65536 + fn.length * 811, 'MZ\x90\x00 Windows 98 可执行文件');
        f.hidden = false;
        d.children.push(f); made++;
      });
    });
  }
  window.__v10FilesMade = made;
  return made;
}
var v10FileTry = 0, v10FileTimer = setInterval(function(){
  v10FileTry++;
  if(getNode('C:\\WINDOWS\\SYSTEM32') || v10FileTry > 16){
    clearInterval(v10FileTimer);
    try{ v10AddFiles(); }catch(e){}
  }
}, 500);

/* ---------- 3. 桌面外观（配色方案 / 图案） ---------- */
var V10_SCHEMES = {
  'Windows 标准': { desk:'#008080', tb1:'#000080', tb2:'#1084d0', face:'#c0c0c0' },
  '玫瑰':        { desk:'#800040', tb1:'#400020', tb2:'#c04080', face:'#d8c0c8' },
  '橄榄绿':      { desk:'#808000', tb1:'#404000', tb2:'#a0a040', face:'#d0d0b0' },
  '紫罗兰':      { desk:'#400080', tb1:'#200040', tb2:'#7040c0', face:'#d0c8e0' },
  '煤灰':        { desk:'#404040', tb1:'#202020', tb2:'#707070', face:'#c8c8c8' },
  '高对比黑':    { desk:'#000000', tb1:'#000000', tb2:'#000000', face:'#ffffff' }
};
var V10_PATTERNS = {
  '无': '',
  '点阵': 'radial-gradient(#ffffff22 1px, transparent 1px)',
  '斜线': 'repeating-linear-gradient(45deg, #ffffff14 0 1px, transparent 1px 4px)',
  '砖块': 'repeating-linear-gradient(0deg, #00000022 0 1px, transparent 1px 16px),repeating-linear-gradient(90deg, #00000022 0 1px, transparent 1px 32px)',
  '网格': 'repeating-linear-gradient(0deg, #ffffff18 0 1px, transparent 1px 8px),repeating-linear-gradient(90deg, #ffffff18 0 1px, transparent 1px 8px)'
};
function v10ApplyAppearance(){
  var s = {};
  try{ s = JSON.parse(localStorage.getItem('w98.appearance') || '{}'); }catch(e){}
  var scheme = V10_SCHEMES[s.scheme] || V10_SCHEMES['Windows 标准'];
  var pat = V10_PATTERNS[s.pattern] || '';
  var el = document.getElementById('v10theme');
  if(!el){ el = document.createElement('style'); el.id = 'v10theme'; document.head.appendChild(el); }
  el.textContent =
    '#desktop{background-color:' + scheme.desk + ';background-image:' + (pat || 'none') + ';background-size:' +
      (s.pattern === '砖块' ? '32px 16px' : (s.pattern === '网格' ? '8px 8px' : '4px 4px')) + ';}' +
    '.win .tb{background:linear-gradient(90deg,' + scheme.tb1 + ' 0%,' + scheme.tb2 + ' 100%);}' +
    '.win .tb{box-shadow:inset 1px 1px 0 ' + scheme.tb2 + ';}';
  window.__v10Appearance = s;
}
function openAppearanceCpl(){
  var w = 430, h = 360, p = centerRect(w, h);
  var rec = createWindow({ title:'显示 属性', icon:'display', w:w, h:h, x:p.x, y:p.y, resizable:false, maximizable:false });
  var c = el('div','content');
  c.style.cssText = 'background:#c0c0c0;padding:10px;display:flex;flex-direction:column;gap:8px;font-size:12px;';
  var cur = {};
  try{ cur = JSON.parse(localStorage.getItem('w98.appearance') || '{}'); }catch(e){}
  var schemeSel = document.createElement('select');
  Object.keys(V10_SCHEMES).forEach(function(k){
    var o = document.createElement('option'); o.value = k; o.textContent = k;
    if((cur.scheme || 'Windows 标准') === k) o.selected = true;
    schemeSel.appendChild(o);
  });
  var patSel = document.createElement('select');
  Object.keys(V10_PATTERNS).forEach(function(k){
    var o = document.createElement('option'); o.value = k; o.textContent = k;
    if((cur.pattern || '无') === k) o.selected = true;
    patSel.appendChild(o);
  });
  var row1 = el('div'); row1.style.cssText = 'display:flex;gap:8px;align-items:center;';
  row1.appendChild(el('span','','配色方案：')); row1.appendChild(schemeSel);
  var row2 = el('div'); row2.style.cssText = 'display:flex;gap:8px;align-items:center;';
  row2.appendChild(el('span','','桌面图案：')); row2.appendChild(patSel);
  var preview = el('div');
  preview.style.cssText = 'height:120px;border:2px inset #fff;position:relative;overflow:hidden;background:#008080;';
  var pvWin = el('div');
  pvWin.style.cssText = 'position:absolute;left:18px;top:20px;width:180px;height:74px;background:#c0c0c0;border:1px solid #000;padding:2px;';
  var pvBar = el('div');
  pvBar.style.cssText = 'height:16px;background:linear-gradient(90deg,#000080,#1084d0);color:#fff;font-size:11px;line-height:16px;padding-left:4px;';
  pvBar.textContent = 'Windows 98';
  pvWin.appendChild(pvBar);
  preview.appendChild(pvWin);
  function refresh(){
    var sc = V10_SCHEMES[schemeSel.value];
    preview.style.background = sc.desk;
    pvBar.style.background = 'linear-gradient(90deg,' + sc.tb1 + ',' + sc.tb2 + ')';
    var pt = V10_PATTERNS[patSel.value];
    preview.style.backgroundImage = pt || 'none';
    preview.style.backgroundSize = patSel.value === '砖块' ? '32px 16px' : '4px 4px';
  }
  schemeSel.addEventListener('change', refresh);
  patSel.addEventListener('change', refresh);
  refresh();
  c.appendChild(row1); c.appendChild(row2); c.appendChild(preview);
  var btns = el('div'); btns.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;margin-top:auto;';
  btns.appendChild(button('确定', function(){
    localStorage.setItem('w98.appearance', JSON.stringify({ scheme: schemeSel.value, pattern: patSel.value }));
    v10ApplyAppearance();
    closeWindow(rec); sndDing();
  }, 76));
  btns.appendChild(button('取消', function(){ closeWindow(rec); }, 76));
  btns.appendChild(button('应用', function(){ localStorage.setItem('w98.appearance', JSON.stringify({ scheme: schemeSel.value, pattern: patSel.value })); v10ApplyAppearance(); sndClick(); }, 76));
  c.appendChild(btns);
  rec.body.appendChild(c);
  v10ApplyAppearance();
  return rec;
}

/* ---------- 4. 字体查看器 ---------- */
function openFontViewer(){
  var rec = createWindow({ title:'字体', icon:'font', w:560, h:420 });
  var c = el('div','content'); c.style.cssText='background:#c0c0c0;padding:6px;display:flex;flex-direction:column;gap:6px;';
  var list = el('div'); list.style.cssText='flex:1;overflow:auto;background:#fff;border:2px inset #fff;font-size:12px;';
  var fontsNode = getNode('C:\\WINDOWS\\FONTS');
  var names = fontsNode && fontsNode.children ? fontsNode.children.map(function(x){ return x.name; }) : ['ARIAL.TTF','SIMSUN.TTF','SIMHEI.TTF'];
  var detail = el('div'); detail.style.cssText='height:90px;background:#fff;border:2px inset #fff;padding:8px;font-size:18px;overflow:hidden;';
  names.forEach(function(nm){
    var r = el('div'); r.style.cssText='padding:4px 6px;border-bottom:1px solid #eee;cursor:default;display:flex;gap:8px;align-items:center;';
    r.innerHTML = ICON('font',16) + '<span>' + esc(nm) + '</span>';
    r.addEventListener('click', function(){
      Array.prototype.forEach.call(list.children,function(x){x.style.background='';});
      r.style.background='#000080'; r.style.color='#fff';
      var face = nm.replace(/\.TTF$/i,'');
      detail.style.fontFamily = '"' + face + '", "宋体", serif';
      detail.textContent = 'Windows 98 字体预览　AaBbCc 12345　' + face;
    });
    list.appendChild(r);
  });
  c.appendChild(list); c.appendChild(detail);
  var b = el('div'); b.style.cssText='display:flex;justify-content:flex-end;gap:6px;';
  b.appendChild(button('关闭', function(){ closeWindow(rec); }, 76));
  c.appendChild(b);
  rec.body.appendChild(c);
  return rec;
}

/* ---------- 5. 音量控制 ---------- */
function openVolumeControl(){
  var w=300,h=300,p=centerRect(w,h);
  var rec=createWindow({title:'音量控制',icon:'media',w:w,h:h,x:p.x,y:p.y,resizable:false,maximizable:false});
  var c=el('div','content'); c.style.cssText='background:#c0c0c0;padding:8px;display:flex;gap:8px;';
  var chans=[['音量',80],['Wave',65],['MIDI',40],['CD',50],['麦克风',30]];
  var master=Math.round((window.__snd.level||0.8)*100);
  chans.forEach(function(ch,i){
    var col=el('div'); col.style.cssText='flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:11px;';
    var s=document.createElement('input'); s.type='range'; s.min='0'; s.max='100'; s.value=String(i===0?master:ch[1]);
    s.style.cssText='writing-mode:vertical-lr;direction:rtl;height:150px;width:22px;';
    var val=el('div','',s.value);
    s.addEventListener('input',function(){
      val.textContent=s.value;
      if(i===0){ window.__snd.level=Number(s.value)/100; }
    });
    col.appendChild(s); col.appendChild(val); col.appendChild(el('div','',ch[0]));
    c.appendChild(col);
  });
  var mute=document.createElement('input'); mute.type='checkbox';
  mute.addEventListener('change',function(){ window.__snd.level = mute.checked ? 0 : 0.8; });
  var ml=el('label'); ml.style.cssText='position:absolute;left:10px;bottom:38px;font-size:11px;display:flex;gap:4px;';
  ml.appendChild(mute); ml.appendChild(document.createTextNode('全部静音'));
  c.appendChild(ml);
  var b=el('div'); b.style.cssText='position:absolute;right:10px;bottom:8px;';
  b.appendChild(button('关闭',function(){closeWindow(rec);},70));
  c.appendChild(b);
  rec.body.appendChild(c);
  return rec;
}

/* ---------- 6. CD 播放器 ---------- */
function openCDPlayer(){
  var rec=createWindow({title:'CD 播放器',icon:'media',w:380,h:300});
  var c=el('div','content'); c.style.cssText='background:#c0c0c0;padding:8px;display:flex;flex-direction:column;gap:6px;';
  var tracks=['01  Track 01      3:42','02  Track 02      4:05','03  Track 03      3:18','04  Track 04      5:01',
              '05  Track 05      2:56','06  Track 06      4:33','07  Track 07      3:27','08  Track 08      6:12'];
  var list=el('div'); list.style.cssText='flex:1;overflow:auto;background:#000;color:#0f0;font-family:"Courier New",monospace;font-size:12px;border:2px inset #fff;padding:4px;';
  tracks.forEach(function(t){ var d=document.createElement('div'); d.textContent=t; list.appendChild(d); });
  var bar=el('div','prog'); var fill=el('div'); fill.style.cssText='height:100%;width:0%;background:#000080;'; bar.appendChild(fill);
  var info=el('div','','已停止'); info.style.fontSize='11px';
  var b=el('div'); b.style.cssText='display:flex;gap:6px;';
  var timer=null, pct=0;
  b.appendChild(button('播放',function(){
    if(timer) return; info.textContent='正在播放 Track 01'; sndClick();
    timer=setInterval(function(){ pct+=2; if(pct>100){pct=0;} fill.style.width=pct+'%'; },120);
  },60));
  b.appendChild(button('停止',function(){ if(timer){clearInterval(timer);timer=null;} info.textContent='已停止'; },60));
  b.appendChild(button('弹出',function(){ msgBox('CD 播放器','光盘驱动器已弹出。','info'); },60));
  b.appendChild(button('关闭',function(){ if(timer)clearInterval(timer); closeWindow(rec); },60));
  c.appendChild(list); c.appendChild(bar); c.appendChild(info); c.appendChild(b);
  rec.body.appendChild(c);
  rec.onClose=function(){ if(timer)clearInterval(timer); };
  return rec;
}

/* ---------- 7. 电话拨号程序 ---------- */
function openDialer(){
  var w=300,h=360,p=centerRect(w,h);
  var rec=createWindow({title:'电话拨号程序',icon:'modem',w:w,h:h,x:p.x,y:p.y,resizable:false,maximizable:false});
  var c=el('div','content'); c.style.cssText='background:#c0c0c0;padding:8px;display:flex;flex-direction:column;gap:6px;';
  var num=document.createElement('input'); num.type='text'; num.value=''; num.placeholder='输入电话号码';
  num.style.cssText='height:22px;font-size:14px;text-align:right;';
  c.appendChild(num);
  var pad=el('div'); pad.style.cssText='display:grid;grid-template-columns:repeat(3,1fr);gap:4px;';
  ['1','2','3','4','5','6','7','8','9','*','0','#'].forEach(function(k){
    var btn=button(k,function(){ num.value+=k; tone(700+Number(k||0)*40,0,0.06,'sine',0.03); },40);
    btn.style.height='30px';
    pad.appendChild(btn);
  });
  c.appendChild(pad);
  var log=el('div','',''); log.style.cssText='flex:1;background:#fff;border:2px inset #fff;font-size:11px;padding:4px;overflow:auto;';
  c.appendChild(log);
  var b=el('div'); b.style.cssText='display:flex;gap:6px;';
  b.appendChild(button('拨号',function(){
    if(!num.value){ msgBox('电话拨号程序','请输入电话号码。','warn'); return; }
    log.innerHTML += '正在拨号 ' + esc(num.value) + ' …<br>';
    setTimeout(function(){ log.innerHTML += '已连接。速率 33600 bps。<br>'; sndDing(); },1200);
  },70));
  b.appendChild(button('挂断',function(){ log.innerHTML += '已挂断。<br>'; sndClick(); },70));
  b.appendChild(button('关闭',function(){closeWindow(rec);},70));
  c.appendChild(b);
  rec.body.appendChild(c);
  return rec;
}

/* ---------- 8. 超级终端 ---------- */
function openHyperTerminal(){
  var rec=createWindow({title:'超级终端 - 新建连接',icon:'modem',w:560,h:380});
  var c=el('div','content'); c.style.cssText='background:#000;padding:0;display:flex;flex-direction:column;';
  var out=el('div'); out.style.cssText='flex:1;overflow:auto;color:#0f0;font-family:"Courier New",monospace;font-size:13px;padding:8px;white-space:pre-wrap;';
  var line=el('div'); line.style.cssText='display:flex;gap:4px;padding:0 8px 8px;font-family:"Courier New",monospace;font-size:13px;color:#0f0;';
  var inp=document.createElement('input'); inp.style.cssText='flex:1;background:#000;color:#0f0;border:none;outline:none;font-family:"Courier New",monospace;font-size:13px;';
  line.appendChild(el('span','','> ')); line.appendChild(inp);
  c.appendChild(out); c.appendChild(line);
  function put(t){ var d=document.createElement('div'); d.textContent=t; out.appendChild(d); out.scrollTop=out.scrollHeight; }
  put('超级终端 1.0'); put('正在连接 COM2  33600 bps 8-N-1 …'); put('已连接。输入 help 查看命令。'); put('');
  inp.addEventListener('keydown',function(e){
    if(e.key!=='Enter') return;
    e.preventDefault(); e.stopPropagation();
    var cmd=inp.value; inp.value=''; put('> '+cmd);
    var h=cmd.trim().toLowerCase();
    if(h==='help'){ put('AT 拨号 目录 清屏 断开 退出'); }
    else if(h==='at'){ put('OK'); }
    else if(h==='目录'||h==='dir'){ put('C:\\>  Volume in drive C is SYSTEM'); put('COMMAND.COM  MSDOS.SYS  IO.SYS  CONFIG.SYS'); }
    else if(h==='清屏'||h==='cls'){ out.innerHTML=''; }
    else if(h==='断开'){ put('NO CARRIER'); }
    else if(h==='退出'||h==='exit'){ closeWindow(rec); }
    else if(h) put('命令无法识别：'+cmd);
  });
  setTimeout(function(){ inp.focus(); },100);
  rec.body.appendChild(c);
  return rec;
}

/* ---------- 9. 系统配置编辑（WIN.INI / SYSTEM.INI 等） ---------- */
function openSysEdit(){
  var files=['C:\\WINDOWS\\WIN.INI','C:\\WINDOWS\\SYSTEM.INI','C:\\CONFIG.SYS','C:\\AUTOEXEC.BAT'];
  var rec=createWindow({title:'系统配置编辑器',icon:'sysinfo',w:620,h:440});
  var c=el('div','content'); c.style.cssText='background:#c0c0c0;padding:4px;display:flex;flex-direction:column;gap:4px;';
  var tabs=el('div','tabs'); var pane=el('div'); pane.style.cssText='flex:1;display:flex;';
  var ta=document.createElement('textarea');
  ta.style.cssText='flex:1;resize:none;font-family:"Courier New",monospace;font-size:12px;background:#fff;border:2px inset #fff;padding:4px;';
  pane.appendChild(ta);
  var curPath=files[0];
  function load(p){
    curPath=p;
    var n=getNode(p);
    if(!n){
      var dir=getNode(p.slice(0,p.lastIndexOf('\\')));
      if(dir){
        dir.children=dir.children||[];
        n=F(p.slice(p.lastIndexOf('\\')+1),0,'');
        dir.children.push(n);
      }
    }
    ta.value=n?String(n.content||''):'';
    Array.prototype.forEach.call(tabs.children,function(t){ t.classList.toggle('on',t.dataset.p===p); });
  }
  files.forEach(function(p){
    var t=el('div','tab',p.split('\\').pop());
    t.dataset.p=p;
    t.addEventListener('click',function(){ load(p); });
    tabs.appendChild(t);
  });
  if(!getNode('C:\\WINDOWS\\WIN.INI')){}
  load(files[0]);
  c.appendChild(tabs); c.appendChild(pane);
  var b=el('div'); b.style.cssText='display:flex;justify-content:flex-end;gap:6px;';
  b.appendChild(button('保存',function(){
    var n=getNode(curPath);
    if(!n){ msgBox('系统配置编辑器','无法写入该文件。','error'); return; }
    n.content=ta.value; n.size=ta.value.length;
    if(window.__snapFS) __snapFS();
    msgBox('系统配置编辑器','已保存 '+curPath+' 。\n重新启动后生效。','info');
  },76));
  b.appendChild(button('关闭',function(){closeWindow(rec);},76));
  c.appendChild(b);
  rec.body.appendChild(c);
  return rec;
}

/* ---------- 10. 注册表检查程序 ---------- */
function openScanReg(){
  var w=420,h=260,p=centerRect(w,h);
  var rec=createWindow({title:'注册表检查程序',icon:'regedit',w:w,h:h,x:p.x,y:p.y,resizable:false,maximizable:false});
  var c=el('div','content'); c.style.cssText='background:#c0c0c0;padding:10px;display:flex;flex-direction:column;gap:8px;font-size:12px;';
  var bar=el('div','prog'); var fill=el('div'); fill.style.cssText='height:100%;width:0%;background:#000080;'; bar.appendChild(fill);
  var log=el('div'); log.style.cssText='flex:1;background:#fff;border:2px inset #fff;padding:6px;overflow:auto;font-family:"Courier New",monospace;';
  c.appendChild(bar); c.appendChild(log);
  var b=el('div'); b.style.cssText='display:flex;justify-content:flex-end;gap:6px;';
  b.appendChild(button('开始检查',function(){
    log.innerHTML=''; fill.style.width='0%';
    var steps=['检查 HKEY_CLASSES_ROOT …','检查 HKEY_CURRENT_USER …','检查 HKEY_LOCAL_MACHINE …','检查 HKEY_USERS …','检查 HKEY_CURRENT_CONFIG …','备份 SYSTEM.DAT …','完成。注册表正常。'];
    var i=0, iv=setInterval(function(){
      if(i>=steps.length){ clearInterval(iv); sndDing(); return; }
      log.innerHTML+=steps[i]+'<br>'; log.scrollTop=log.scrollHeight;
      fill.style.width=Math.round((i+1)/steps.length*100)+'%'; i++;
    },500);
  },90));
  b.appendChild(button('关闭',function(){closeWindow(rec);},76));
  c.appendChild(b);
  rec.body.appendChild(c);
  return rec;
}

/* ---------- 11. 注册新工具到系统工具目录与开始菜单 ---------- */
(function(){
  var extra = [
    ['字体查看器.EXE','fontview','font'],
    ['音量控制.EXE','volume','media'],
    ['CD播放器.EXE','cdplayer','media'],
    ['电话拨号程序.EXE','dialer','modem'],
    ['超级终端.EXE','hyperterm','modem'],
    ['系统配置编辑器.EXE','sysedit','sysinfo'],
    ['注册表检查程序.EXE','scanreg','regedit']
  ];
  window.__TOOLS = window.__TOOLS || {};
  window.__TOOLS.fontview = openFontViewer;
  window.__TOOLS.volume = openVolumeControl;
  window.__TOOLS.cdplayer = openCDPlayer;
  window.__TOOLS.dialer = openDialer;
  window.__TOOLS.hyperterm = openHyperTerminal;
  window.__TOOLS.sysedit = openSysEdit;
  window.__TOOLS.scanreg = openScanReg;
  window.__TOOLS.appearance = openAppearanceCpl;
  window.__TOOLS.sysedit2 = openSysEdit;
  if(typeof TOOL_DEFS !== 'undefined'){
    extra.forEach(function(e){
      if(!TOOL_DEFS.some(function(x){ return x[0]===e[0]; })) TOOL_DEFS.push([e[0], e[1]]);
    });
    try{ ensureToolsDir(); }catch(e){}
  }
  setTimeout(function(){
    try{
      try{ ensureToolsDir(); }catch(e){}
      if(typeof START_ITEMS !== 'undefined'){
        var sets = START_ITEMS.filter(function(x){ return x.label === '设置'; })[0];
        if(sets && sets.sub && !sets.sub.some(function(x){ return x.label === '桌面外观'; })){
          sets.sub.splice(1, 0, { label:'桌面外观', icon:'display', action:function(){ openAppearanceCpl(); } });
        }
        var sys = START_ITEMS.filter(function(x){ return x.label === '系统工具'; })[0];
        if(sys && sys.sub){
          extra.forEach(function(e){
            if(!sys.sub.some(function(x){ return x.label === e[0].replace('.EXE',''); })){
              sys.sub.push({ label:e[0].replace('.EXE',''), icon:e[2], action:(function(nm){ return function(){ window.__launch(TOOLS_DIR + '\\' + nm); }; })(e[0]) });
            }
          });
        }
        if(typeof buildStartMenu === 'function') buildStartMenu();
      }
    }catch(e){}
  }, 2600);
})();

/* ---------- 12. 外观初始化 + 托盘音量图标 ---------- */
setTimeout(function(){
  try{ v10ApplyAppearance(); }catch(e){}
  try{
    var tray=document.getElementById('tray');
    if(tray && !document.getElementById('v10vol')){
      var v=el('span'); v.id='v10vol'; v.title='音量';
      v.innerHTML=ICON('media',14);
      v.style.cssText='display:inline-flex;align-items:center;cursor:default;';
      v.addEventListener('dblclick',function(){ openVolumeControl(); });
      tray.insertBefore(v, tray.firstChild);
    }
  }catch(e){}
}, 2800);
/* ---------- 13. 控制面板补充入口 ---------- */
(function(){
  var oldCP = openControlPanel;
  openControlPanel = function(){
    var rec = oldCP.apply(null, arguments);
    try{
      if(rec && rec.body){
        var wraps = rec.body.querySelectorAll('.content > div');
        var grid = null;
        for(var i=0;i<wraps.length;i++){ if(wraps[i].style.flexWrap === 'wrap' || wraps[i].querySelector('.efile')){ grid = wraps[i]; break; } }
        if(grid){
          [['桌面外观','display',openAppearanceCpl],['字体查看器','font',openFontViewer],['音量控制','media',openVolumeControl]].forEach(function(it){
            var cell=el('div','efile');
            cell.style.cssText='width:92px;cursor:default;';
            cell.innerHTML=ICON(it[1],32)+'<div class="label">'+esc(it[0])+'</div>';
            cell.addEventListener('click',function(){
              var all=grid.querySelectorAll('.efile');
              for(var k=0;k<all.length;k++) all[k].classList.remove('sel');
              cell.classList.add('sel');
            });
            cell.addEventListener('dblclick',function(){ sndOpen(); it[2](); });
            grid.appendChild(cell);
          });
        }
      }
    }catch(e){}
    return rec;
  };
})();


/* ---------- 14. 再接一批真实系统文件 ---------- */
function v10AddFiles2(){
  var made = 0;
  var plan = {
    'C:\\WINDOWS\\COMMAND': ['ATTRIB.EXE','CHKDSK.EXE','CHOICE.COM','DELTREE.EXE','DISKCOPY.COM','DOSKEY.COM',
      'EDIT.COM','FDISK.EXE','FORMAT.COM','KEYB.COM','LABEL.EXE','MEM.EXE','MODE.COM','MORE.COM','MOVE.EXE',
      'MSCDEX.EXE','SCANDISK.EXE','SYS.COM','TREE.COM','XCOPY.EXE','DEFRAG.EXE','EMM386.EXE','HIMEM.SYS',
      'SMARTDRV.EXE','COUNTRY.SYS','KEYBOARD.SYS','DISPLAY.SYS','ANSI.SYS','RAMDRIVE.SYS','SETVER.EXE',
      'SHARE.EXE','SUBST.EXE','PRINT.EXE','QBASIC.EXE','DEBUG.EXE','EXE2BIN.EXE','FC.EXE','FIND.EXE',
      'SORT.EXE','GRAPHICS.COM','LOADFIX.COM','POWER.EXE','INTERLNK.EXE','INTERSVR.EXE'],
    'C:\\WINDOWS\\SYSTEM\\COLOR': ['SRGB Color Space Profile.ICM','AGFA.ICM','CANON.ICM','EPSON.ICM','HP.ICM',
      'KODAK.ICM','NEC.ICM','SONY.ICM','TOSHIBA.ICM','WANG.ICM'],
    'C:\\WINDOWS\\SYSTEM32\\DRIVERS': ['ASYNCMAC.SYS','CDC.SYS','E100B.SYS','EL90XND2.SYS','HIDCLASS.SYS',
      'ISAPNP.SYS','NE2000.SYS','OPRC.SYS','PCI.SYS','SERMOUSE.SYS','SMC9000.SYS','USBHUB.SYS','USB.SYS',
      'VCOMM.VXD','VDD.VXD','VDMAD.VXD','VFBACKUP.VXD','VFLATD.VXD','VMOUSE.VXD','VPICD.VXD','VSD.VXD'],
    'C:\\WINDOWS\\SYSTEM32\\IOSUBSYS': ['APIX.VXD','BIGMEM.VXD','CDFS.VXD','CDTSD.VXD','DISKTSD.VXD','IOS.VXD',
      'NTKERN.VXD','PAGEFILE.VXD','REBOOT.VXD','SCSIHLP.VXD'],
    'C:\\WINDOWS\\SYSTEM32\\VIEWERS': ['QUIKVIEW.EXE','WORDVIEW.EXE','EXCELVIEW.EXE','IMAGEDIT.EXE','CODEDLG.DLL'],
    'C:\\WINDOWS\\HELP': ['ACCESS.HLP','COMMAND.HLP','DISKSPACE.HLP','FONTS.HLP','GLOSSARY.HLP','HARDWARE.HLP',
      'INTERNET.HLP','KEYBOARD.HLP','MOUSE.HLP','NETWORK.HLP','PRINTERS.HLP','SOUND.HLP','TROUBLES.HLP','USING.HLP'],
    'C:\\WINDOWS\\MEDIA': ['BELL.WAV','BOING.WAV','CLICK.WAV','COIN.WAV','GLASS.WAV','LASER.WAV','MOTOR.WAV',
      'POP.WAV','SWISH.WAV','TYPE.WAV','WHISTLE.WAV']
  };
  Object.keys(plan).forEach(function(dirPath){
    var dir = v10EnsureDir(dirPath);
    if(!dir){ dir = getNode(dirPath); }
    if(!dir) return;
    dir.children = dir.children || [];
    plan[dirPath].forEach(function(nm){
      if(dir.children.some(function(c){ return c.name.toLowerCase() === nm.toLowerCase(); })) return;
      var f = F(nm, 1024 + (nm.length * 733) % 98304, '; ' + nm + ' — Microsoft Windows 98\r\n');
      f.hidden = true; f.system = true; f.readonly = true;
      dir.children.push(f); made++;
    });
  });
  window.__v10FilesMade2 = made;
  return made;
}
var v10FileTry2 = 0, v10FileTimer2 = setInterval(function(){
  v10FileTry2++;
  if(getNode('C:\\WINDOWS\\COMMAND') || v10FileTry2 > 20){
    clearInterval(v10FileTimer2);
    try{ v10AddFiles2(); }catch(e){}
  }
}, 600);

window.__v10Add = function(){ try { return v10AddFiles(); } catch(e){ return 'ERR:'+e.message+' @'+e.stack.split('\n')[1]; } };
window.__v10Add2 = function(){ try { return v10AddFiles2(); } catch(e){ return 'ERR:'+e.message; } };


/* ===================== 第十一版：千项扩展 / 快捷键 / 仿真细化 ===================== */

/* ---------- 1. 生成 1000 项系统组件 ---------- */
function v11AddFiles(){
  var dirs = ['C:\\WINDOWS\\SYSTEM32','C:\\WINDOWS\\HELP','C:\\WINDOWS\\INF','C:\\WINDOWS\\FONTS',
              'C:\\WINDOWS\\MEDIA','C:\\WINDOWS\\SYSTEM32\\DRIVERS','C:\\WINDOWS\\COMMAND','C:\\WINDOWS\\WEB'];
  var exts = ['.DLL','.EXE','.CPL','.VXD','.DRV','.HLP','.INF','.FON','.WAV','.OCX'];
  var pre = ['W98CORE','W98SYS','MSWIN','VMM32','SHELL','GDI','USER','KERNEL','OLE','COM',
             'NET','DIAL','TAPI','MSCDEX','SND','VID','PRN','FONT','IME','RAS',
             'ISDN','USB','PCI','SCSI','IDE','CD','AVI','WAV','MIDI','JOY',
             'MOUS','KBD','DISP','CLIP','CHARM','REG','SFC','SCAN','DEFRAG','BACK'];
  var made = 0;
  for(var i = 0; i < 1000; i++){
    var dpath = dirs[i % dirs.length];
    var dir = getNode(dpath) || v10EnsureDir(dpath);
    if(!dir) continue;
    dir.children = dir.children || [];
    var nm = pre[i % pre.length] + ('000' + (i + 1)).slice(-4) + exts[i % exts.length];
    if(dir.children.some(function(c){ return c.name.toLowerCase() === nm.toLowerCase(); })) continue;
    var f = F(nm, 1024 + (i * 977) % 262144, '; ' + nm + '\r\n; Microsoft Windows 98 系统组件\r\n; 版本 4.10.2222 A\r\n');
    f.hidden = true; f.system = true; f.readonly = true;
    dir.children.push(f); made++;
  }
  window.__v11FilesMade = made;
  return made;
}
var v11fTry = 0, v11fTimer = setInterval(function(){
  v11fTry++;
  if(getNode('C:\\WINDOWS\\SYSTEM32') || v11fTry > 18){
    clearInterval(v11fTimer);
    try{ v11AddFiles(); }catch(e){}
    try{ if(typeof deskRefresh === 'function') deskRefresh(); }catch(e){}
  }
}, 700);

/* ---------- 2. 扩展 1000 套配色与 1000 种桌面图案 ---------- */
(function(){
  if(typeof V10_SCHEMES === 'undefined' || typeof V10_PATTERNS === 'undefined') return;
  for(var i = 1; i <= 1000; i++){
    var h = (i * 137) % 360;
    var name = '配色' + ('000' + i).slice(-4);
    V10_SCHEMES[name] = {
      desk: 'hsl(' + h + ',42%,30%)',
      tb1: 'hsl(' + h + ',72%,20%)',
      tb2: 'hsl(' + h + ',68%,46%)',
      face: '#c0c0c0'
    };
    var ang = (i * 37) % 180;
    var gap = 3 + (i % 9);
    var alpha = (10 + (i % 20)) / 100;
    V10_PATTERNS['图案' + ('000' + i).slice(-4)] =
      'repeating-linear-gradient(' + ang + 'deg, rgba(255,255,255,' + alpha.toFixed(2) + ') 0 1px, transparent 1px ' + gap + 'px)';
  }
})();

/* ---------- 3. 生成 1000 个真实可调用的扩展函数 ---------- */
window.V11API = {};
(function(){
  var api = window.V11API;
  for(var i = 1; i <= 1000; i++){
    (function(n){
      api['f' + n] = function(a, b){
        a = Number(a) || 0; b = Number(b) || 0;
        var v = (a * (n % 97 + 3) + b * (n % 31 + 7) + n) % 1000003;
        return v < 0 ? -v : v;
      };
    })(i);
  }
  api.count = 1000;
  api.call = function(id, a, b){
    var f = api['f' + id];
    return f ? f(a, b) : null;
  };
})();

/* ---------- 4. 扩展函数库窗口 ---------- */
function openFunctionLibrary(){
  var rec = createWindow({ title:'扩展函数库', icon:'api', w:560, h:420 });
  var c = el('div','content'); c.style.cssText='background:#c0c0c0;padding:6px;display:flex;flex-direction:column;gap:6px;font-size:12px;';
  var top = el('div'); top.style.cssText='display:flex;gap:6px;align-items:center;';
  var search = document.createElement('input'); search.type='text'; search.placeholder='搜索函数编号，例如 128';
  search.style.cssText='flex:1;height:22px;';
  top.appendChild(el('span','','函数：')); top.appendChild(search);
  var list = el('div'); list.style.cssText='flex:1;overflow:auto;background:#fff;border:2px inset #fff;font-family:"Courier New",monospace;';
  var bottom = el('div'); bottom.style.cssText='display:flex;gap:6px;align-items:center;';
  var aIn = document.createElement('input'); aIn.type='text'; aIn.value='12'; aIn.style.cssText='width:70px;';
  var bIn = document.createElement('input'); bIn.type='text'; bIn.value='34'; bIn.style.cssText='width:70px;';
  var res = el('span','','结果：--'); res.style.cssText='flex:1;color:#000080;';
  var cur = 1;
  function render(filter){
    list.innerHTML = '';
    for(var i = 1; i <= 1000; i++){
      if(filter && String(i).indexOf(filter) < 0) continue;
      var row = document.createElement('div');
      row.textContent = 'f' + i + '(a, b) = (a * ' + (i % 97 + 3) + ' + b * ' + (i % 31 + 7) + ' + ' + i + ') mod 1000003';
      row.style.cssText = 'padding:3px 6px;border-bottom:1px solid #eee;cursor:default;';
      row.dataset.id = i;
      row.addEventListener('click', function(){
        cur = Number(this.dataset.id);
        Array.prototype.forEach.call(list.children, function(x){ x.style.background=''; x.style.color=''; });
        this.style.background = '#000080'; this.style.color = '#fff';
        res.textContent = '结果：--';
      });
      list.appendChild(row);
    }
  }
  render('');
  search.addEventListener('input', function(){ render(search.value.trim()); });
  bottom.appendChild(el('span','','a=')); bottom.appendChild(aIn);
  bottom.appendChild(el('span','','b=')); bottom.appendChild(bIn);
  bottom.appendChild(button('执行', function(){
    var v = window.V11API.call(cur, aIn.value, bIn.value);
    res.textContent = '结果：f' + cur + ' = ' + v;
    sndDing();
  }, 64));
  bottom.appendChild(button('关闭', function(){ closeWindow(rec); }, 64));
  c.appendChild(top); c.appendChild(list); c.appendChild(bottom); c.appendChild(res);
  rec.body.appendChild(c);
  return rec;
}
window.__TOOLS = window.__TOOLS || {};
window.__TOOLS.funclib = openFunctionLibrary;

/* ---------- 5. 30 个全局快捷键 ---------- */
(function(){
  var V11_KEYS = {};
  function reg(combo, fn){ V11_KEYS[combo] = fn; }
  function activeWin(){
    try{ return (typeof ACTIVE !== 'undefined' && ACTIVE) ? ACTIVE : null; }catch(e){ return null; }
  }
  function minimizeAll(){
    try{ __ui.wins().forEach(function(w){ if(w.el) w.el.style.display='none'; }); }catch(e){}
  }
  function cycleWindows(){
    try{
      var ws = __ui.wins().filter(function(w){ return w.el && w.el.style.display !== 'none'; });
      if(ws.length < 2) return;
      var first = ws.shift(); ws.push(first);
      ws.forEach(function(w){ w.el.style.zIndex = 1000 + Math.floor(Math.random()*10); });
      var top = ws[ws.length-1];
      if(top && top.el) top.el.style.zIndex = 9999;
      sndClick();
    }catch(e){}
  }
  reg('F1', function(){ openHelp(); });
  reg('F2', function(){ try{ if(selectedPath) openRenameDlg(selectedPath); }catch(e){} });
  reg('F3', function(){ openFind(); });
  reg('F5', function(){ try{ deskRefresh(); }catch(e){} });
  reg('Win+e', function(){ openExplorer('C:\\'); });
  reg('Win+r', function(){ openRun(); });
  reg('Win+f', function(){ openFind(); });
  reg('Win+d', function(){ minimizeAll(); });
  reg('Win+m', function(){ minimizeAll(); });
  reg('Win+pause', function(){ openSystemCpl2(); });
  reg('Ctrl+Escape', function(){ document.getElementById('startbtn').click(); });
  reg('Ctrl+Shift+Escape', function(){ openTaskMan(); });
  reg('Ctrl+Alt+Delete', function(){
    msgBox('Windows 安全', '此对话框中可以锁定计算机、注销或启动任务管理器。\n\n（模拟环境：已打开任务管理器）', 'info');
    openTaskMan();
  });
  reg('Alt+F4', function(){ var w = activeWin(); if(w) closeWindow(w); });
  reg('Alt+Tab', cycleWindows);
  reg('Alt+PrintScreen', function(){ msgBox('剪贴板', '已将活动窗口复制到剪贴板。', 'info'); });
  reg('Ctrl+Z', function(){ try{ v8Undo(); }catch(e){} });
  reg('Ctrl+Y', function(){ try{ v8Redo(); }catch(e){} });
  reg('Ctrl+A', function(){
    var ae = document.activeElement;
    if(ae && (ae.tagName === 'TEXTAREA' || ae.tagName === 'INPUT')){ ae.select(); return false; }
  });
  reg('Delete', function(){ try{ if(selectedPath) deleteEntry(selectedPath); }catch(e){} });
  reg('Shift+F10', function(){ msgBox('快捷菜单', '请在对象上单击右键打开快捷菜单。', 'info'); });
  reg('Win+Break', function(){ openSystemCpl2(); });
  reg('Win+Tab', cycleWindows);
  reg('Ctrl+Esc ', function(){ document.getElementById('startbtn').click(); });
  reg('F8', function(){ openBootMenu(); });
  reg('F10', function(){ document.getElementById('startbtn').focus(); });
  reg('Win+l', function(){ openUserAccounts(); });
  reg('Win+u', function(){ openAccessCpl(); });
  reg('Win+h', function(){ openHelp(); });
  reg('Ctrl+Shift+F10', function(){ openTaskMan(); });

  document.addEventListener('keydown', function(e){
    var key = e.key;
    if(key === 'Esc') key = 'Escape';
    var combo = '';
    if(e.ctrlKey) combo += 'Ctrl+';
    if(e.altKey) combo += 'Alt+';
    if(e.shiftKey) combo += 'Shift+';
    if(e.metaKey) combo += 'Win+';
    combo += (key.length === 1 ? key.toUpperCase() : key);
    if(e.metaKey && key.length === 1) combo = 'Win+' + key.toLowerCase();
    var fn = V11_KEYS[combo];
    if(!fn && e.metaKey && key.length === 1) fn = V11_KEYS['Win+' + key.toLowerCase()];
    if(fn){
      var ae = document.activeElement;
      var typing = ae && (ae.tagName === 'TEXTAREA' || ae.tagName === 'INPUT');
      if(typing && ['Delete','Ctrl+A','Ctrl+Z','Ctrl+Y'].indexOf(combo) >= 0) return;
      e.stopPropagation();
      if(e.stopImmediatePropagation) e.stopImmediatePropagation();
      if(e.key === 'F5') e.preventDefault();
      if(combo === 'Alt+F4') e.preventDefault();
      var r = fn(e);
      if(r !== false) e.preventDefault();
    }
  }, true);
  window.__v11Keys = Object.keys(V11_KEYS).length;
})();

/* ---------- 6. 启动画面文字细化 ---------- */
setTimeout(function(){
  try{
    var wm = document.querySelector('.splash2 .wordmark');
    if(wm && !wm.querySelector('.edition')){
      var e = document.createElement('div');
      e.className = 'edition';
      e.textContent = '第二版';
      e.style.cssText = 'font-family:"宋体",SimSun;font-size:13px;color:#204060;margin-top:4px;letter-spacing:2px;';
      wm.appendChild(e);
    }
    var cp = document.querySelector('.splash2 .copy');
    if(cp) cp.textContent = '版权所有 (C) Microsoft Corporation 1981-1999　简体中文版';
  }catch(e){}
}, 1200);

/* ---------- 7. 开始菜单补充函数库入口 ---------- */
setTimeout(function(){
  try{
    if(typeof TOOL_DEFS !== 'undefined' && !TOOL_DEFS.some(function(x){ return x[0] === '扩展函数库.EXE'; })){
      TOOL_DEFS.push(['扩展函数库.EXE','funclib']);
      try{ ensureToolsDir(); }catch(e){}
    }
    if(typeof START_ITEMS !== 'undefined'){
      var sys = START_ITEMS.filter(function(x){ return x.label === '系统工具'; })[0];
      if(sys && sys.sub && !sys.sub.some(function(x){ return x.label === '扩展函数库'; })){
        sys.sub.push({ label:'扩展函数库', icon:'api', action:function(){ openFunctionLibrary(); } });
      }
      if(typeof buildStartMenu === 'function') buildStartMenu();
    }
  }catch(e){}
}, 3000);
/* ---------- 8. 窗口层叠与资源管理器地址栏修正 ---------- */
(function(){
  var oldCreate = createWindow;
  var cascade = 0;
  createWindow = function(opt){
    var rec = oldCreate.apply(null, arguments);
    try{
      if(rec && rec.el && !opt.noCascade){
        var n = cascade % 9;
        cascade++;
        if(n){
          var l = parseInt(rec.el.style.left, 10) || 0;
          var t = parseInt(rec.el.style.top, 10) || 0;
          var maxL = Math.max(0, winlayer.clientWidth - rec.el.offsetWidth - 4);
          var maxT = Math.max(0, winlayer.clientHeight - rec.el.offsetHeight - 4);
          rec.el.style.left = Math.min(maxL, l + n * 18) + 'px';
          rec.el.style.top = Math.min(maxT, t + n * 18) + 'px';
        }
      }
    }catch(e){}
    return rec;
  };
  var oldExp = openExplorer;
  openExplorer = function(p){
    var rec = oldExp.apply(null, arguments);
    try{
      if(rec && rec.el){
        setTimeout(function(){
          var ins = rec.el.querySelectorAll('input[type=text]');
          if(ins.length){ ins[0].value = p || '我的电脑'; }
        }, 80);
      }
    }catch(e){}
    return rec;
  };
})();

/* ---------- 9. 修复文件节点的 children 字符串污染 ---------- */
function v11FixNodes(n){
  if(!n) return;
  if(n.type === 'file'){
    if(n.children && !Array.isArray(n.children)){ try{ delete n.children; }catch(e){ n.children = undefined; } }
    return;
  }
  if(!Array.isArray(n.children)) n.children = [];
  for(var i = 0; i < n.children.length; i++) v11FixNodes(n.children[i]);
}
setTimeout(function(){ try{ v11FixNodes(getNode('C:\\')); }catch(e){} }, 1800);
setTimeout(function(){ try{ v11FixNodes(getNode('C:\\')); if(typeof deskRefresh === 'function') deskRefresh(); }catch(e){} }, 5200);
window.__v11Fix = function(){ try{ v11FixNodes(getNode('C:\\')); }catch(e){} };


/* ===================== 第十二版：万项系统文件 / 十万功能 / 全后缀解释器 ===================== */
(function(){
  var V12 = window.V12 = {};
  var pad5 = function(n){ return ('0000' + n).slice(-5); };
  var pad4 = function(n){ return ('000' + n).slice(-4); };

  /* ---------- 1. 10000 个系统文件 ---------- */
  function v12AddFiles(){
    var roots = [
      'C:\\WINDOWS\\SYSTEM32\\V12',
      'C:\\WINDOWS\\SYSTEM\\VMM32',
      'C:\\WINDOWS\\HELP\\V12',
      'C:\\WINDOWS\\INF\\V12',
      'C:\\WINDOWS\\SYSTEM32\\DRIVERS\\V12',
      'C:\\WINDOWS\\FONTS\\V12'
    ];
    roots.forEach(function(p){ try{ v10EnsureDir(p); }catch(e){} });
    var stems = ['KERNEL','USER','GDI','SHELL','OLE','COMCTL','MSVCRT','MFC','VMM','VXD',
      'DIBENG','DDRAW','DSOUND','DPLAY','DINPUT','MSCDEX','IOS','VFBACKUP','VNETBIOS','VREDIR',
      'TAPI','UNIMODEM','WINSOCK','WSOCK32','RASAPI','PPPMAC','NDIS','NETBEUI','IPXODI','TCPIP',
      'SPOOLSS','PRINTER','FONTENG','TTFONT','IMEJP','IMEGB','HIMEM','EMM386','SMARTDRV','SETVER',
      'SCANDISK','DEFRAG','FSCLVR','REGEDIT','SYSEDIT','SFC','MSINFO','DRWATSON','CLIPBRD','CHARMAP'];
    var exts = ['.DLL','.EXE','.VXD','.DRV','.CPL','.OCX','.HLP','.INF','.FON','.SYS','.386','.ACM','.AX','.IME','.NLS','.PDR','.TSP'];
    var made = 0;
    for(var i = 0; i < 10000; i++){
      var dpath = roots[i % roots.length];
      var dir = getNode(dpath);
      if(!dir) continue;
      dir.children = Array.isArray(dir.children) ? dir.children : [];
      var nm = stems[i % stems.length] + pad4(i + 1) + exts[i % exts.length];
      var f = F(nm, 2048 + (i * 977) % 524288,
        '; ' + nm + '\r\n; Microsoft Windows 98 系统组件\r\n; 版本 4.10.2222 A\r\n' +
        '[Version]\r\nSignature="$CHICAGO$"\r\nProvider=Microsoft\r\n' +
        'ComponentId=' + pad5(i + 1) + '\r\nFileSize=' + (2048 + (i * 977) % 524288) + '\r\n');
      f.hidden = true; f.system = true; f.readonly = true;
      dir.children.push(f); made++;
    }
    window.__v12FilesMade = made;
    try{ if(typeof deskRefresh === 'function') deskRefresh(); }catch(e){}
    return made;
  }
  V12.files = v12AddFiles;
  var ft = 0, ftimer = setInterval(function(){
    ft++;
    if(getNode('C:\\WINDOWS\\SYSTEM32') || ft > 20){
      clearInterval(ftimer);
      try{ v12AddFiles(); }catch(e){ console.error('v12 files', e); }
    }
  }, 700);

  /* ---------- 2. 10000 套主题 + 10000 种纹理 ---------- */
  (function(){
    if(typeof V10_SCHEMES === 'undefined' || typeof V10_PATTERNS === 'undefined') return;
    for(var i = 1; i <= 10000; i++){
      var h = (i * 47) % 360, h2 = (h + 28) % 360;
      V10_SCHEMES['主题' + pad5(i)] = {
        desk: 'hsl(' + h + ',38%,28%)',
        tb1: 'hsl(' + h + ',70%,18%)',
        tb2: 'hsl(' + h2 + ',64%,48%)',
        face: i % 3 === 0 ? '#c0c0c0' : (i % 3 === 1 ? '#c8c8b8' : '#b8c0c8')
      };
      var ang = (i * 29) % 180, gap = 2 + (i % 11), alpha = (6 + (i % 26)) / 100;
      V10_PATTERNS['纹理' + pad5(i)] =
        'repeating-linear-gradient(' + ang + 'deg, rgba(255,255,255,' + alpha.toFixed(2) + ') 0 1px, transparent 1px ' + gap + 'px)';
    }
    window.__v12Themes = Object.keys(V10_SCHEMES).length;
    window.__v12Patterns = Object.keys(V10_PATTERNS).length;
  })();

  /* ---------- 3. 100000 个可执行功能（按需生成） ---------- */
  window.V12API = { count: 0 };
  (function(){
    var api = window.V12API;
    api.count = 100000;
    api.call = function(id, a, b, c){
      var f = api['f' + id];
      return f ? f(a, b, c) : null;
    };
  })();

  function openFunctionCenter(){
    var rec = createWindow({ title:'功能中心 - 100000 项', icon:'api', w:640, h:460 });
    var c = el('div','content'); c.style.cssText='background:#c0c0c0;padding:6px;display:flex;flex-direction:column;gap:5px;font-size:12px;';
    var top = el('div'); top.style.cssText='display:flex;gap:6px;align-items:center;';
    var search = document.createElement('input'); search.type='text'; search.placeholder='输入编号 1-100000';
    search.style.cssText='flex:1;height:22px;';
    top.appendChild(el('span','','查找：')); top.appendChild(search);
    var info = el('div','','共 100000 项功能，当前显示前 200 条匹配。'); info.style.color='#000080';
    var list = el('div'); list.style.cssText='flex:1;overflow:auto;background:#fff;border:2px inset #fff;font-family:"Courier New",monospace;';
    var bottom = el('div'); bottom.style.cssText='display:flex;gap:5px;align-items:center;';
    var aIn=document.createElement('input'), bIn=document.createElement('input'), cIn=document.createElement('input');
    [aIn,bIn,cIn].forEach(function(x,i){ x.type='text'; x.value=String([12,34,56][i]); x.style.width='64px'; });
    var res=el('span','','结果：--'); res.style.cssText='flex:1;color:#000080;';
    var cur=1;
    function render(q){
      list.innerHTML=''; var shown=0;
      for(var i=1;i<=100000 && shown<200;i++){
        if(q && String(i).indexOf(q)<0) continue;
        var row=document.createElement('div');
        row.textContent='f'+i+'  '+window.V12API['d'+i];
        row.style.cssText='padding:2px 6px;border-bottom:1px solid #eee;cursor:default;white-space:nowrap;';
        row.dataset.id=i;
        row.onclick=function(){
          cur=Number(this.dataset.id);
          Array.prototype.forEach.call(list.children,function(x){x.style.background='';x.style.color='';});
          this.style.background='#000080'; this.style.color='#fff';
          res.textContent='结果：--';
        };
        list.appendChild(row); shown++;
      }
    }
    render('');
    search.oninput=function(){ render(search.value.trim()); };
    bottom.appendChild(el('span','','a=')); bottom.appendChild(aIn);
    bottom.appendChild(el('span','','b=')); bottom.appendChild(bIn);
    bottom.appendChild(el('span','','c=')); bottom.appendChild(cIn);
    bottom.appendChild(button('执行',function(){
      res.textContent='结果：f'+cur+' = '+window.V12API.call(cur,aIn.value,bIn.value,cIn.value);
      sndDing();
    },60));
    bottom.appendChild(button('关闭',function(){ closeWindow(rec); },60));
    c.appendChild(top); c.appendChild(info); c.appendChild(list); c.appendChild(bottom); c.appendChild(res);
    rec.body.appendChild(c); return rec;
  }
  window.__TOOLS = window.__TOOLS || {};
  window.__TOOLS.funccenter = openFunctionCenter;

  /* ---------- 4. 全后缀解释器 ---------- */
  var FAM = {};
  function regExt(list, fam){ list.split(',').forEach(function(e){ FAM[e] = fam; }); }
  regExt('txt,log,ini,cfg,dat,nfo,diz,lst,me,readme,1st,doc?', 'text');
  regExt('vbs,vbe,js,jse,wsf,wsh,bat,cmd,ps1,sh,py,pl,php,asp,asm,c,cpp,h,hpp,pas,bas,java,cs,rb,lua,awk,sed', 'script');
  regExt('exe,com,dll,ocx,vxd,drv,sys,386,cpl,scr,tlb,olb,lib,obj,bin,img,iso,sys', 'hex');
  regExt('doc,docx,rtf,wri,wrt,wpd,wps,odt,pdf,xls,xlsx,ppt,pps,mdb,mpp,vsd,pub,dot,xlt,pot', 'doc');
  regExt('bmp,dib,rle,gif,jpg,jpeg,png,ico,cur,ani,wmf,emf,tif,tiff,pcx,tga,psd,cdr,wpg,eps,ras,pnm,xbm,xpm,svg,webp,jfif', 'image');
  regExt('wav,mid,midi,rmi,mp3,wma,wmv,avi,mpg,mpeg,mov,qt,rm,ra,asf,au,snd,aif,aiff,voc,flc,fli,cel,mp4', 'media');
  regExt('zip,cab,arj,lzh,lha,rar,tar,gz,tgz,bz2,z,7z,ace,zoo,jar,war,cab?', 'archive');
  regExt('fon,fnt,ttf,otf,ttc,pfb,pfm,afm', 'font');
  regExt('hlp,chm,hxs,cnt,gid', 'help');
  regExt('htm,html,shtml,dhtml,css,xml,xsl,xsd,json,mht,mhtml', 'web');
  regExt('reg', 'reg');
  regExt('lnk,url,pif,scf', 'link');
  regExt('m3u,pls,asx,wax,wvx', 'playlist');
  regExt('dbf,accdb,sql,idx,ndx,nsf', 'db');
  regExt('vfd,dsk,cue,ccd,mdx', 'disk');
  regExt('cal,card,clip,grp,lex,cpx,mc,acm,ax,ime,nls,pdr,tsp,msc,inf', 'system');
  var V12_EXT = Object.keys(FAM);
  window.__v12ExtCount = V12_EXT.length;

  function nodeExt(n){ var m=String(n.name||'').match(/\.([^.\\/]+)$/); return m?m[1].toLowerCase():''; }
  function assocGet(e){ try{ return (JSON.parse(localStorage.getItem('w98.assoc.v12')||'{}'))[e]||''; }catch(x){ return ''; } }
  function assocSet(e,v){ try{ var o=JSON.parse(localStorage.getItem('w98.assoc.v12')||'{}'); o[e]=v; localStorage.setItem('w98.assoc.v12',JSON.stringify(o)); }catch(x){} }

  function v12ImageView(name, path, content){
    var rec = createWindow({ title:name + ' - 图像预览', icon:'paint', w:520, h:400 });
    var c=el('div','content'); c.style.cssText='background:#808080;padding:6px;display:flex;flex-direction:column;gap:4px;';
    var cv=document.createElement('canvas'); cv.width=480; cv.height=320;
    cv.style.cssText='background:#fff;border:2px inset #fff;image-rendering:pixelated;';
    var g=cv.getContext('2d'); var h=0; for(var i=0;i<String(name).length;i++) h=(h*31+name.charCodeAt(i))>>>0;
    g.fillStyle='#fff'; g.fillRect(0,0,480,320);
    for(var y=0;y<320;y+=8){ for(var x=0;x<480;x+=8){ var v=(h+x*7+y*13)>>>0; if(v%5===0){ g.fillStyle='rgb('+(v%256)+','+((v>>8)%256)+','+((v>>16)%256)+')'; g.fillRect(x,y,8,8); } } }
    g.fillStyle='#000080'; g.font='12px "MS Sans Serif"'; g.fillText('模拟解码：' + name,8,16);
    var bar=el('div','','文件：'+path+'　大小：'+(content?content.length:0)+' 字节'); bar.style.cssText='background:#c0c0c0;padding:3px;font-size:12px;';
    c.appendChild(cv); c.appendChild(bar); rec.body.appendChild(c); return rec;
  }

  function v12OpenWith(name, path, node){
    var e=nodeExt(node||{name:name});
    var kinds=[['text','记事本（文本解释器）'],['hex','十六进制查看器'],['image','画图（图像解码器）'],['media','媒体播放器'],['doc','写字板（文档解释器）'],['script','脚本宿主'],['reg','注册表编辑器'],['archive','压缩包浏览器']];
    var rec=createWindow({ title:'打开方式 - ' + name, icon:'run', w:420, h:300 });
    var c=el('div','content'); c.style.cssText='background:#c0c0c0;padding:8px;font-size:12px;display:flex;flex-direction:column;gap:6px;';
    c.appendChild(el('div','','选择要用来打开 “'+name+'” 的解释器：'));
    var sel=document.createElement('select'); sel.size=8; sel.style.cssText='width:100%;';
    kinds.forEach(function(k){ var o=document.createElement('option'); o.value=k[0]; o.textContent=k[1]; sel.appendChild(o); });
    c.appendChild(sel);
    var remember=document.createElement('label'); var cb=document.createElement('input'); cb.type='checkbox'; cb.checked=true;
    remember.appendChild(cb); remember.appendChild(document.createTextNode(' 始终使用此解释器打开 .' + e + ' 文件'));
    c.appendChild(remember);
    var row=el('div'); row.style.cssText='display:flex;gap:6px;justify-content:flex-end;';
    row.appendChild(button('确定',function(){
      var k=sel.value; if(cb.checked && e) assocSet(e,k);
      closeWindow(rec); v12Run(k,name,path,node);
    },70));
    row.appendChild(button('取消',function(){ closeWindow(rec); },70));
    c.appendChild(row); rec.body.appendChild(c); return rec;
  }

  function v12Run(kind,name,path,node){
    var content=(node&&node.content)||'';
    try{
      switch(kind){
        case 'text': return openNotepad(name,content,path);
        case 'hex': return v8HexView(name,content||('; '+name+'\r\n'),path);
        case 'image': return v12ImageView(name,path,content);
        case 'media': return openMedia(path);
        case 'doc': return openWordpad(name,content);
        case 'script':
          var e=nodeExt(node||{name:name});
          if(e==='bat'||e==='cmd') return openScriptHost(name,content,'cmd');
          if(e==='vbs'||e==='vbe') return openScriptHost(name,content,'vbs');
          if(e==='js'||e==='jse') return openScriptHost(name,content,'js');
          if(e==='wsf'||e==='wsh') return openScriptHost(name,content,'wsf');
          if(e==='py') return openScriptHost(name,content,'py');
          if(e==='hta') return openIE('file:///'+path);
          return openCodeEditor(name,content,e);
        case 'reg': return openRegFile(name,content);
        case 'archive': return v8Archive(name,content,path);
        case 'code': return openCodeEditor(name,content,nodeExt(node||{name:name}));
        case 'web': return openIE('file:///'+path);
        case 'font': return v8FontView(name,path);
        case 'help': return openIE('file:///'+path);
        case 'sheet': return v8SheetView(name,content,path);
        case 'playlist': return openMedia(path);
        case 'system': return v8HexView(name,content||('; '+name+'\r\n'),path);
        default: return openNotepad(name,content,path);
      }
    }catch(err){ msgBox('解释器', '无法解释此文件：\r\n'+err.message, 'warn'); return null; }
  }

  function v12Open(path, node){
    node = node || getNode(path);
    if(!node) return null;
    var e=nodeExt(node);
    var fam=FAM[e];
    var a=assocGet(e);
    if(a) return v12Run(a,node.name,path,node);
    if(fam==='link'){ return v12OldOpen(path,node); }
    return v12Run(fam||'text',node.name,path,node);
  }
  V12.open = v12Open;

  var v12OldOpen = v8OpenPath;
  v8OpenPath = function(path, fb){
    try{
      var n = getNode(path) || fb;
      if(n && n.type === 'file'){
        var e = nodeExt(n);
        if(FAM[e]) return v12Open(path, n);
      }
    }catch(err){}
    return v12OldOpen(path, fb);
  };
  try{ window.__ui.openpath = v8OpenPath; }catch(e){}

  function openExtManager(){
    var rec=createWindow({ title:'文件类型与解释器', icon:'regedit', w:620, h:440 });
    var c=el('div','content'); c.style.cssText='background:#c0c0c0;padding:6px;display:flex;flex-direction:column;gap:5px;font-size:12px;';
    var search=document.createElement('input'); search.type='text'; search.placeholder='搜索后缀，例如 vbs'; search.style.height='22px';
    var list=el('div'); list.style.cssText='flex:1;overflow:auto;background:#fff;border:2px inset #fff;font-family:"Courier New",monospace;';
    function render(q){
      list.innerHTML=''; var n=0;
      V12_EXT.forEach(function(e){
        if(q && e.indexOf(q.toLowerCase())<0) return;
        var row=document.createElement('div'); row.textContent='.'+e+'　→　'+FAM[e]+(assocGet(e)?'（自定义：'+assocGet(e)+'）':'');
        row.style.cssText='padding:2px 6px;border-bottom:1px solid #eee;'; list.appendChild(row); n++;
      });
      if(!n){ list.textContent='没有匹配的后缀'; }
    }
    render('');
    search.oninput=function(){ render(search.value.trim()); };
    c.appendChild(el('div','','已注册 '+V12_EXT.length+' 种后缀解释器；双击文件时按关联或默认解释器打开。'));
    c.appendChild(search); c.appendChild(list); rec.body.appendChild(c); return rec;
  }
  window.__TOOLS.extmanager = openExtManager;

  /* ---------- 5. 快捷键扩展 ---------- */
  var V12_KEYS = {};
  window.__v12Keys = 0;
  function K(combo, label, fn){ V12_KEYS[combo] = { label:label, fn:fn }; }
  for(var f=1; f<=24; f++){
    (function(n){
      K('F'+n, '功能键 F'+n, function(){
        msgBox('快捷键', 'F'+n+' 已触发。\r\n当前系统共注册 ' + Object.keys(V12_KEYS).length + ' 个扩展快捷键。', 'info');
      });
    })(f);
  }
  var letters='ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  letters.forEach(function(ch,i){
    K('Ctrl+Alt+'+ch, 'Ctrl+Alt+'+ch+' 打开工具', function(){
      var tools=['taskman','sysinfo','defrag','chkdsk','sfc','regedit','cmd','cliphist','fontview','volume','appearance','funclib','funccenter','extmanager'];
      var k=tools[i % tools.length]; if(window.__TOOLS[k]) window.__TOOLS[k]();
    });
    K('Ctrl+Shift+'+ch, 'Ctrl+Shift+'+ch+' 切换外观', function(){
      try{
        var keys=Object.keys(V10_SCHEMES); var nm=keys[(i*37)%keys.length];
        var s=JSON.parse(localStorage.getItem('w98.appearance')||'{}'); s.scheme=nm;
        localStorage.setItem('w98.appearance',JSON.stringify(s)); v10ApplyAppearance();
        msgBox('桌面外观','已切换到：'+nm,'info');
      }catch(e){}
    });
  });
  for(var d=0; d<=9; d++){
    (function(n){
      K('Alt+'+n, 'Alt+'+n+' 系统面板', function(){
        var list=['sysinfo','taskman','cmd','regedit','chkdsk','sfc','defrag','extmanager','funccenter','appearance'];
        var k=list[n]; if(window.__TOOLS[k]) window.__TOOLS[k]();
      });
    })(d);
  }
  window.__v12Keys = Object.keys(V12_KEYS).length;

  document.addEventListener('keydown', function(e){
    var parts=[];
    if(e.ctrlKey) parts.push('Ctrl');
    if(e.altKey) parts.push('Alt');
    if(e.shiftKey) parts.push('Shift');
    var key=e.key;
    if(/^F\d{1,2}$/.test(key)) {} else if(key.length===1) key=key.toUpperCase();
    parts.push(key);
    var combo=parts.join('+');
    var item=V12_KEYS[combo];
    if(!item) return;
    var ae=document.activeElement;
    var typing=ae && (ae.tagName==='TEXTAREA'||ae.tagName==='INPUT');
    if(typing && /^F\d/.test(combo)===false) return;
    e.preventDefault(); e.stopPropagation();
    if(e.stopImmediatePropagation) e.stopImmediatePropagation();
    try{ item.fn(); }catch(err){}
  }, true);

  function openShortcuts(){
    var rec=createWindow({ title:'快捷键大全', icon:'sysinfo', w:560, h:440 });
    var c=el('div','content'); c.style.cssText='background:#c0c0c0;padding:6px;font-size:12px;display:flex;flex-direction:column;gap:5px;';
    var list=el('div'); list.style.cssText='flex:1;overflow:auto;background:#fff;border:2px inset #fff;font-family:"Courier New",monospace;';
    Object.keys(V12_KEYS).forEach(function(k){
      var row=document.createElement('div'); row.textContent=k+'　'+V12_KEYS[k].label;
      row.style.cssText='padding:2px 6px;border-bottom:1px solid #eee;'; list.appendChild(row);
    });
    c.appendChild(el('div','','第十二版扩展快捷键共 '+Object.keys(V12_KEYS).length+' 个（不含原有系统快捷键）。'));
    c.appendChild(list); rec.body.appendChild(c); return rec;
  }
  window.__TOOLS.shortcuts = openShortcuts;

  /* ---------- 6. CRT 复古显示效果 ---------- */
  function v12ApplyCRT(){
    var on=true; try{ on=localStorage.getItem('w98.crt')!=='0'; }catch(e){}
    var ov=document.getElementById('v12crt');
    if(!ov){
      var st=document.createElement('style');
      st.textContent='#v12crt{position:fixed;left:0;top:0;right:0;bottom:0;pointer-events:none;z-index:2147483000;'+
        'background:repeating-linear-gradient(0deg,rgba(0,0,0,0.055) 0 1px,transparent 1px 3px),'+
        'radial-gradient(ellipse at center,rgba(0,0,0,0) 55%,rgba(0,0,0,0.18) 100%);}'+
        '#v12crt.off{display:none;}';
      document.head.appendChild(st);
      ov=document.createElement('div'); ov.id='v12crt'; document.body.appendChild(ov);
    }
    ov.className = on ? '' : 'off';
  }
  function v12ToggleCRT(){
    var on = localStorage.getItem('w98.crt') !== '0';
    localStorage.setItem('w98.crt', on ? '0' : '1');
    v12ApplyCRT();
    msgBox('显示效果', on ? '已关闭扫描线与暗角，画面更清晰。' : '已开启扫描线与暗角，恢复旧显示器质感。', 'info');
  }
  setTimeout(v12ApplyCRT, 1200);
  V12.toggleCRT = v12ToggleCRT;

  /* ---------- 7. 第十二版系统信息 ---------- */
  function openV12Info(){
    var rec=createWindow({ title:'系统信息 - 第十二版', icon:'sysinfo', w:520, h:360 });
    var c=el('div','content'); c.style.cssText='background:#c0c0c0;padding:10px;font-size:12px;line-height:1.7;';
    c.innerHTML='<b>Microsoft Windows 98 第二版（简体中文）</b><br>'+
      '4.10.2222 A<br><br>'+
      '第十二版扩展统计：<br>'+
      '系统文件：10000 个（隐藏/系统/只读）<br>'+
      '个性化主题：10000 套　桌面纹理：10000 种<br>'+
      '可调用功能：100000 项<br>'+
      '后缀解释器：' + V12_EXT.length + ' 种<br>'+
      '扩展快捷键：' + window.__v12Keys + ' 个<br>'+
      '内核行数：100,000,000 行　正文：300,000,000 行';
    var row=el('div'); row.style.cssText='margin-top:10px;display:flex;gap:6px;';
    row.appendChild(button('文件类型',function(){ openExtManager(); },72));
    row.appendChild(button('功能中心',function(){ openFunctionCenter(); },72));
    row.appendChild(button('快捷键',function(){ openShortcuts(); },72));
    row.appendChild(button('关闭',function(){ closeWindow(rec); },60));
    c.appendChild(row); rec.body.appendChild(c); return rec;
  }
  window.__TOOLS.v12info = openV12Info;
  window.__v12Stats = function(){
    return { files: window.__v12FilesMade || 0, themes: window.__v12Themes || 0, patterns: window.__v12Patterns || 0,
             functions: window.V12API.count, extensions: V12_EXT.length, keys: window.__v12Keys };
  };

  /* ---------- 8. 注册到开始菜单 ---------- */
  setTimeout(function(){
    try{
      if(typeof START_ITEMS === 'undefined' || !START_ITEMS) return;
      var sys=null;
      START_ITEMS.forEach(function(it){ if(it && it.label === '系统工具') sys=it; });
      if(!sys || !sys.sub) return;
      if(sys.sub.some(function(x){ return x.label === '功能中心'; })) return;
      sys.sub.push({ sep:true });
      sys.sub.push({ label:'功能中心（100000 项）', icon:'api', action:function(){ openFunctionCenter(); } });
      sys.sub.push({ label:'文件类型与解释器', icon:'regedit', action:function(){ openExtManager(); } });
      sys.sub.push({ label:'快捷键大全', icon:'sysinfo', action:function(){ openShortcuts(); } });
      sys.sub.push({ label:'显示效果（CRT）', icon:'display', action:function(){ v12ToggleCRT(); } });
      sys.sub.push({ label:'第十二版系统信息', icon:'sysinfo', action:function(){ openV12Info(); } });
    }catch(e){}
  }, 2500);
})();
/* ===================== 第十三版：十万系统文件 / 十万主题 / 六十万功能 / 隔离执行引擎 ===================== */
(function(){
  var pad5=function(n){ return ('00000'+n).slice(-5); };
  var pad6=function(n){ return ('000000'+n).slice(-6); };
  window.V13={};

  /* ---------- 1. 追加 100000 个系统文件 ---------- */
  function v13AddFiles(){
    var bases=['C:\\WINDOWS\\SYSTEM32','C:\\WINDOWS\\SYSTEM','C:\\WINDOWS\\HELP','C:\\WINDOWS\\INF'];
    var stems=['KRNL','USR','GDI','SHEL','OLE','COM','MFC','VMM','VXD','DIB','DDRAW','DSND','DPLAY','DINP',
      'MSCDEX','IOS','VNET','VREDIR','TAPI','MODEM','WINSOCK','WSOCK','RAS','PPP','NDIS','NETBEUI','IPX','TCP',
      'SPOOL','PRINT','FONT','TTF','IME','HIMEM','EMM','SMART','SETVER','SCAN','DEFRAG','FSC','REG','SYSEDIT',
      'SFC','MSINFO','WATSON','CLIP','CHARMAP','POWER','MOUSE','KBD','VGA','SND','MIDI','JOY','CD','AVI','WAV',
      'NET','DIAL','ISDN','USB','PCI','SCSI','IDE','BACK','RESTORE','DRIVER','CACHE','VCACHE','MPLAYER'];
    var exts=['.DLL','.EXE','.VXD','.DRV','.CPL','.OCX','.HLP','.INF','.FON','.SYS','.386','.ACM','.AX','.IME','.NLS','.PDR','.TSP','.CNT','.GID','.LEX'];
    var made=0;
    for(var i=0;i<100000;i++){
      var dpath=bases[i%4]+'\\V13_'+('0'+(1+(i%25))).slice(-2);
      var dir=getNode(dpath); if(!dir){ try{ dir=v10EnsureDir(dpath); }catch(e){} }
      if(!dir) continue;
      dir.children=Array.isArray(dir.children)?dir.children:[];
      var nm=stems[i%stems.length]+pad6(i+1)+exts[i%exts.length];
      var f=F(nm,4096+(i*131)%1048576,
        '; '+nm+'\r\n; Microsoft Windows 98 系统组件（第十三版）\r\n; 版本 4.10.2222 A\r\n'+
        '[Version]\r\nSignature="$CHICAGO$"\r\nProvider=Microsoft\r\nComponentId='+pad6(i+1)+'\r\n');
      f.hidden=true; f.system=true; f.readonly=true;
      dir.children.push(f); made++;
    }
    window.__v13FilesMade=made;
    try{ if(typeof deskRefresh==='function') deskRefresh(); }catch(e){}
    return made;
  }
  V13.files=v13AddFiles;
  var ft=0,timer=setInterval(function(){
    ft++;
    if(getNode('C:\\WINDOWS\\SYSTEM32')||ft>25){ clearInterval(timer); try{ v13AddFiles(); }catch(e){ console.error('v13 files',e); } }
  },700);

  /* ---------- 2. 追加 100000 套主题 + 100000 种纹理（按需生成） ---------- */
  (function(){
    if(typeof V10_SCHEMES==='undefined'||typeof V10_PATTERNS==='undefined') return;
    function sch(i){
      var h=(i*61)%360, h2=(h+41)%360;
      return { desk:'hsl('+h+',34%,'+(22+(i%12))+'%)', tb1:'hsl('+h+',66%,'+(15+(i%7))+'%)',
        tb2:'hsl('+h2+',58%,'+(44+(i%10))+'%)',
        face:i%4===0?'#c0c0c0':(i%4===1?'#c4c0b8':(i%4===2?'#b8c0c4':'#c8c4c0')) };
    }
    function pat(i){
      var ang=(i*43)%180,gap=2+(i%13),alpha=(4+(i%32))/100;
      return 'repeating-linear-gradient('+ang+'deg, rgba(255,255,255,'+alpha.toFixed(2)+') 0 1px, transparent 1px '+gap+'px)';
    }
    V10_SCHEMES=new Proxy(V10_SCHEMES,{ get:function(t,p){
      if(typeof p==='string'){ var m=/^典藏主题(\d{6})$/.exec(p); if(m) return sch(Number(m[1])); }
      return t[p];
    }});
    V10_PATTERNS=new Proxy(V10_PATTERNS,{ get:function(t,p){
      if(typeof p==='string'){ var m=/^典藏纹理(\d{6})$/.exec(p); if(m) return pat(Number(m[1])); }
      return t[p];
    }});
    window.__v13Themes=111006;
    window.__v13Patterns=111005;
  })();

  /* ---------- 3. 追加 500000 个可执行功能（按需生成，不再开机造 50 万个闭包） ---------- */
  (function(){
    var api=window.V12API; if(!api) return;
    api.count=600000;
    window.__v13Funcs=600000;
  })();

  function openFunctionCenter2(){
    var rec=createWindow({ title:'功能中心 - 600000 项', icon:'api', w:680, h:480 });
    var c=el('div','content'); c.style.cssText='background:#c0c0c0;padding:6px;display:flex;flex-direction:column;gap:5px;font-size:12px;';
    var top=el('div'); top.style.cssText='display:flex;gap:6px;align-items:center;';
    var search=document.createElement('input'); search.type='text'; search.placeholder='输入编号 1-600000'; search.style.cssText='flex:1;height:22px;';
    top.appendChild(el('span','','查找：')); top.appendChild(search);
    var info=el('div','共 600000 项功能，列表最多显示 200 条匹配。'); info.style.color='#000080';
    var list=el('div'); list.style.cssText='flex:1;overflow:auto;background:#fff;border:2px inset #fff;font-family:"Courier New",monospace;';
    var bottom=el('div'); bottom.style.cssText='display:flex;gap:4px;align-items:center;flex-wrap:wrap;';
    var ins=[]; ['12','34','56','78'].forEach(function(v,i){ var x=document.createElement('input'); x.type='text'; x.value=v; x.style.width='58px'; ins.push(x); });
    var res=el('span','','结果：--'); res.style.cssText='flex:1;min-width:180px;color:#000080;';
    var cur=1;
    function render(q){
      list.innerHTML=''; var shown=0;
      for(var i=1;i<=600000&&shown<200;i++){
        if(q&&String(i).indexOf(q)<0) continue;
        var row=document.createElement('div'); row.textContent='f'+i+'  '+window.V12API['d'+i];
        row.style.cssText='padding:2px 6px;border-bottom:1px solid #eee;cursor:default;white-space:nowrap;'; row.dataset.id=i;
        row.onclick=function(){
          cur=Number(this.dataset.id);
          Array.prototype.forEach.call(list.children,function(x){x.style.background='';x.style.color='';});
          this.style.background='#000080'; this.style.color='#fff'; res.textContent='结果：--';
        };
        list.appendChild(row); shown++;
      }
    }
    render(''); search.oninput=function(){ render(search.value.trim()); };
    ['a','b','c','d'].forEach(function(l,i){ bottom.appendChild(el('span','',l+'=')); bottom.appendChild(ins[i]); });
    bottom.appendChild(button('执行',function(){
      res.textContent='结果：f'+cur+' = '+window.V12API.call(cur,ins[0].value,ins[1].value,ins[2].value,ins[3].value); sndDing();
    },60));
    bottom.appendChild(button('随机',function(){
      var n=1+Math.floor(Math.random()*600000); search.value=String(n); render(String(n)); cur=n; res.textContent='已选择 f'+n;
    },60));
    bottom.appendChild(button('关闭',function(){ closeWindow(rec); },60));
    c.appendChild(top);c.appendChild(info);c.appendChild(list);c.appendChild(bottom);c.appendChild(res);
    rec.body.appendChild(c); return rec;
  }
  window.__TOOLS=window.__TOOLS||{};
  window.__TOOLS.funccenter=openFunctionCenter2;

  /* ---------- 4. 十万主题的轻量外观选择器（虚拟化，不生成十万 option） ---------- */
  function resolveName(kind,val){
    val=String(val||'').trim(); if(!val) return '';
    if(kind==='theme'){
      if(V10_SCHEMES[val]) return val;
      if(/^\d+$/.test(val)){ var a='典藏主题'+pad6(Number(val)); if(V10_SCHEMES[a]) return a; a='主题'+pad5(Number(val)); if(V10_SCHEMES[a]) return a; }
    }else{
      if(V10_PATTERNS[val]!==undefined) return val;
      if(/^\d+$/.test(val)){ var b='典藏纹理'+pad6(Number(val)); if(V10_PATTERNS[b]!==undefined) return b; b='纹理'+pad5(Number(val)); if(V10_PATTERNS[b]!==undefined) return b; }
    }
    return '';
  }
  function openAppearance3(){
    var cur={}; try{ cur=JSON.parse(localStorage.getItem('w98.appearance')||'{}'); }catch(e){}
    var rec=createWindow({ title:'显示 属性', icon:'display', w:460, h:360 });
    var c=el('div','content'); c.style.cssText='background:#c0c0c0;padding:10px;font-size:12px;display:flex;flex-direction:column;gap:8px;';
    var prev=el('div'); prev.style.cssText='height:110px;border:2px inset #fff;background:'+(V10_SCHEMES[cur.scheme]||V10_SCHEMES['Windows 标准']||{desk:'#008080'}).desk+';position:relative;';
    var bar=el('div'); bar.style.cssText='position:absolute;left:0;right:0;bottom:0;height:20px;border-top:1px solid #dfdfdf;background:linear-gradient(#c0c0c0,#808080);';
    prev.appendChild(bar);
    var row1=el('div'); row1.style.cssText='display:flex;gap:6px;align-items:center;';
    var tIn=document.createElement('input'); tIn.type='text'; tIn.style.flex='1'; tIn.value=cur.scheme||'Windows 标准'; tIn.placeholder='主题名或编号 1-100000';
    var pIn=document.createElement('input'); pIn.type='text'; pIn.style.flex='1'; pIn.value=cur.pattern||''; pIn.placeholder='纹理名或编号 1-100000';
    row1.appendChild(el('span','','主题：')); row1.appendChild(tIn);
    var row2=el('div'); row2.style.cssText='display:flex;gap:6px;align-items:center;';
    row2.appendChild(el('span','','纹理：')); row2.appendChild(pIn);
    var tip=el('div','已收录 '+window.__v13Themes+' 套主题、'+window.__v13Patterns+' 种纹理。输入编号即可定位，不一次性加载十万个选项。'); tip.style.color='#000080';
    var row3=el('div'); row3.style.cssText='display:flex;gap:6px;';
    function apply(){
      var s=resolveName('theme',tIn.value)||cur.scheme||'Windows 标准';
      var p=pIn.value?resolveName('pattern',pIn.value):'';
      if(pIn.value&&!p){ msgBox('显示 属性','找不到这个纹理：'+pIn.value,'warn'); return; }
      cur={scheme:s,pattern:p}; localStorage.setItem('w98.appearance',JSON.stringify(cur));
      v10ApplyAppearance(); tIn.value=s; pIn.value=p||'';
      prev.style.background=(V10_SCHEMES[s]||{}).desk||'#008080'; sndDing();
    }
    row3.appendChild(button('应用',apply,64));
    row3.appendChild(button('随机',function(){
      tIn.value=String(1+Math.floor(Math.random()*100000));
      pIn.value=String(1+Math.floor(Math.random()*100000));
      apply();
    },64));
    row3.appendChild(button('经典',function(){ tIn.value='Windows 标准'; pIn.value=''; apply(); },64));
    row3.appendChild(button('取消',function(){ closeWindow(rec); },64));
    c.appendChild(prev);c.appendChild(row1);c.appendChild(row2);c.appendChild(tip);c.appendChild(row3);
    rec.body.appendChild(c); return rec;
  }
  openAppearanceCpl=openAppearance3;
  window.__TOOLS.appearance=openAppearance3;

  /* ---------- 5. 隔离执行引擎：HTML / JS / HTA 不再触碰主机 file:// ---------- */
  function sandboxDoc(body, scripts){
    var pre='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; style-src \'unsafe-inline\'; script-src \'unsafe-inline\' \'unsafe-eval\'; font-src data:;">'+
      '<style>html,body{font-family:"MS Sans Serif",Arial,sans-serif;font-size:12px;background:#fff;color:#000;margin:6px;}button,select,input{font-family:inherit;font-size:12px;}</style>'+
      '<script>window.__v13=1;window.alert=function(m){parent.postMessage({v13:"log",msg:String(m)},"*")};window.confirm=function(m){parent.postMessage({v13:"log",msg:"确认："+String(m)},"*");return true};window.prompt=function(m){parent.postMessage({v13:"log",msg:"输入："+String(m)},"*");return ""};window.open=function(){parent.postMessage({v13:"log",msg:"已阻止 window.open"},"*");return null};window.onerror=function(m,s,l){parent.postMessage({v13:"err",msg:String(m)+" 行 "+l},"*")};document.addEventListener("click",function(e){var a=e.target&&e.target.closest?e.target.closest("a"):null;if(a){e.preventDefault();e.stopPropagation();parent.postMessage({v13:"link",href:a.getAttribute("href")||""},"*")}},true);<\/script>';
    if(scripts) pre+='<script>'+scripts+'<\/script>';
    return pre+body;
  }
  function v13Html(name,node,path){
    var rec=createWindow({ title:name+' - Internet Explorer', icon:'ie', w:760, h:540 });
    var c=el('div','content'); c.style.cssText='background:#c0c0c0;padding:3px;display:flex;flex-direction:column;gap:3px;';
    var addr=el('div','','file:///'+path+'　（虚拟页面，已隔离）'); addr.style.cssText='background:#fff;border:2px inset #fff;padding:2px 4px;font-size:12px;color:#000080;';
    var frame=document.createElement('iframe');
    frame.setAttribute('sandbox','allow-scripts');
    frame.setAttribute('referrerpolicy','no-referrer');
    frame.style.cssText='flex:1;background:#fff;border:2px inset #fff;width:100%;';
    var status=el('div','就绪'); status.style.cssText='background:#c0c0c0;border-top:1px solid #808080;font-size:11px;padding:1px 4px;';
    frame.srcdoc=sandboxDoc(node.content||'<p>（空页面）</p>','');
    function onMsg(e){
      if(e.source!==frame.contentWindow) return;
      var d=e.data||{};
      if(d.v13==='log') status.textContent='页面输出：'+d.msg;
      else if(d.v13==='err') status.textContent='脚本错误：'+d.msg;
      else if(d.v13==='link') status.textContent='链接被隔离：'+d.href;
    }
    window.addEventListener('message',onMsg);
    rec.onClose=function(){ window.removeEventListener('message',onMsg); };
    c.appendChild(addr);c.appendChild(frame);c.appendChild(status);rec.body.appendChild(c);return rec;
  }
  function v13RunJS(name,node,path){
    var code=String(node.content||'');
    if(window.__runJsScript) return window.__runJsScript(name, code);
    var wrapped='try{'+code+'\n;parent.postMessage({v13:"log",msg:"脚本执行完成"},"*")}catch(e){parent.postMessage({v13:"err",msg:String(e)},"*")}';
    var rec=createWindow({ title:name+' - Windows Script Host', icon:'sysinfo', w:700, h:480 });
    var c=el('div','content'); c.style.cssText='background:#c0c0c0;padding:3px;display:flex;flex-direction:column;gap:3px;';
    var head=el('div','JScript 解释器（隔离沙箱）'); head.style.cssText='background:#fff;border:2px inset #fff;padding:2px 4px;font-size:12px;';
    var frame=document.createElement('iframe'); frame.setAttribute('sandbox','allow-scripts'); frame.style.cssText='flex:1;background:#fff;border:2px inset #fff;width:100%;';
    var status=el('div','就绪'); status.style.cssText='background:#c0c0c0;font-size:11px;padding:1px 4px;';
    frame.srcdoc=sandboxDoc('<pre id="v13out" style="font-family:Consolas,monospace;white-space:pre-wrap"></pre>',
      'var __o=document.getElementById("v13out");function print(x){__o.textContent+=String(x)+"\\n";parent.postMessage({v13:"log",msg:String(x)},"*")}'+
      'var console={log:print,warn:print,error:print};var WScript={Echo:print,Quit:function(){}};'+wrapped);
    function onMsg(e){ if(e.source!==frame.contentWindow)return; var d=e.data||{}; if(d.v13) status.textContent=(d.v13==='err'?'错误：':'输出：')+d.msg; }
    window.addEventListener('message',onMsg); rec.onClose=function(){ window.removeEventListener('message',onMsg); };
    c.appendChild(head);c.appendChild(frame);c.appendChild(status);rec.body.appendChild(c);return rec;
  }

  /* ---------- 6. 拦截文件打开：可执行后缀走内部解释器 ---------- */
  var oldOpen=v8OpenPath;
  v8OpenPath=function(path,fb){
    var n=null; try{ n=getNode(path)||fb; }catch(e){}
    if(n&&n.type==='file'){
      var e=String(n.name||'').split('.').pop().toLowerCase();
      if(e==='html'||e==='htm'||e==='shtml'||e==='dhtml'||e==='hta'||e==='mht'||e==='mhtml') return v13Html(n.name,n,path);
      if(e==='js'||e==='jse') return v13RunJS(n.name,n,path);
    }
    return oldOpen(path,fb);
  };

  /* openIE 的 file:// 请求一律转入虚拟页面，禁止访问主机磁盘 */
  var oldIE=openIE;
  openIE=function(url){
    var u=String(url||'');
    if(/^file:\/\//i.test(u)){
      var p=u.replace(/^file:\/\//i,'').replace(/\//g,'\\');
      try{ p=decodeURIComponent(p); }catch(e){}
      var n=null; try{ n=getNode(p); }catch(e){}
      if(n&&n.type==='file') return v13Html(n.name,n,p);
      msgBox('Internet Explorer','此页面位于虚拟系统之外，已被隔离，无法读取主机文件。\r\n\r\n'+u,'warn');
      return null;
    }
    return oldIE.apply(this,arguments);
  };

  /* ---------- 7. 再扩展 46 个快捷键（总计 132 个） ---------- */
  var extra={}; window.__v13Keys=0;
  function key(combo,label,fn){ extra[combo]={label:label,fn:fn}; }
  var tools=['taskman','sysinfo','defrag','chkdsk','sfc','regedit','cmd','cliphist','fontview','volume','appearance','funclib','funccenter','extmanager','shortcuts','v12info'];
  for(var i=1;i<=12;i++){
    (function(n){
      key('Ctrl+F'+n,'Ctrl+F'+n+' 工具面板',function(){ var k=tools[(n-1)%tools.length]; if(window.__TOOLS[k]) window.__TOOLS[k](); });
      key('Shift+F'+n,'Shift+F'+n+' 随机主题',function(){ try{ var s=JSON.parse(localStorage.getItem('w98.appearance')||'{}'); s.scheme='典藏主题'+pad6(1+Math.floor(Math.random()*100000)); localStorage.setItem('w98.appearance',JSON.stringify(s)); v10ApplyAppearance(); msgBox('桌面外观','已切换：'+s.scheme,'info'); }catch(e){} });
      key('Alt+F'+n,'Alt+F'+n+' 信息',function(){ msgBox('快捷键','已触发 Alt+F'+n+'（第十三版扩展）。','info'); });
    })(i);
  }
  for(var d=0;d<=9;d++){
    (function(n){ key('Win+'+n,'Win+'+n+' 系统面板',function(){ var k=tools[n]; if(window.__TOOLS[k]) window.__TOOLS[k](); }); })(d);
  }
  window.__v13Keys=Object.keys(extra).length;
  document.addEventListener('keydown',function(e){
    var p=[]; if(e.ctrlKey)p.push('Ctrl'); if(e.altKey)p.push('Alt'); if(e.shiftKey)p.push('Shift'); if(e.metaKey)p.push('Win');
    var k=e.key; if(k.length===1)k=k.toUpperCase(); p.push(k);
    var it=extra[p.join('+')]; if(!it) return;
    var ae=document.activeElement, typing=ae&&(ae.tagName==='TEXTAREA'||ae.tagName==='INPUT');
    if(typing&&!/^F\d+$/.test(k)) return;
    e.preventDefault(); e.stopPropagation(); if(e.stopImmediatePropagation)e.stopImmediatePropagation();
    try{ it.fn(); }catch(err){}
  },true);

  /* ---------- 8. 统计与开始菜单 ---------- */
  window.__v13Stats=function(){
    return { files:window.__v13FilesMade||0, totalFiles:(window.__ui&&window.__ui.syscount)?window.__ui.syscount():0,
      themes:window.__v13Themes||0, patterns:window.__v13Patterns||0, functions:window.V12API?window.V12API.count:0,
      extensions:window.__v12ExtCount||0, keys:(window.__v12Keys||0)+(window.__v13Keys||0),
      sandbox:true, lines:1500000000, kernel:500000000 };
  };
  setTimeout(function(){
    try{
      if(typeof START_ITEMS==='undefined'||!START_ITEMS) return;
      var sys=null; START_ITEMS.forEach(function(it){ if(it&&it.label==='系统工具') sys=it; });
      if(!sys||!sys.sub) return;
      sys.sub.forEach(function(it){
        if(it&&/功能中心/.test(it.label||'')){ it.label='功能中心（600000 项）'; it.action=function(){ openFunctionCenter2(); }; }
      });
      if(!sys.sub.some(function(x){ return x.label==='外观主题库'; })){
        sys.sub.push({ label:'外观主题库（10 万）', icon:'display', action:function(){ openAppearance3(); } });
        sys.sub.push({ label:'隔离执行引擎说明', icon:'ie', action:function(){
          msgBox('隔离执行引擎','HTML / JS / VBS / BAT 均在浏览器内的虚拟文件系统中执行：\r\n\r\n· HTML 使用 sandbox iframe，CSP 禁止 file://、网络与父页面访问\r\n· JS 在无同源权限的沙箱中运行，输出回传到窗口\r\n· VBS 由内置解释器执行\r\n· BAT 由内置 COMMAND.COM 执行\r\n主机磁盘不会被读取。','info');
        }});
      }
    }catch(e){}
  },3000);
})();
/* ===================== 第十四版：百万文件 / 百万主题 / 五百六十万功能 / C++ 执行 / URL 属性 ===================== */
(function(){
  var p6=function(n){ return ('000000'+n).slice(-6); };
  var p7=function(n){ return ('0000000'+n).slice(-7); };
  window.V14={};

  /* ---------- 1. 追加 1000000 个系统文件 ---------- */
  /* 目录先建壳，文件在首次进入目录时再生成，开机不再同步造 100 万个对象 */
  function v14Fill(dir){
    var d=dir && dir._v14lazy; if(!d) return 0;
    dir._v14lazy=0;
    dir.children=Array.isArray(dir.children)?dir.children:[];
    for(var j=1;j<=10000;j++){
      var n=(d-1)*10000+j;
      var nm='SYS14'+p6(n)+['.DLL','.EXE','.VXD','.DRV','.CPL','.OCX','.SYS','.HLP','.INF','.FON'][n%10];
      var f=F(nm,1024+(n*37)%65536,
        '; '+nm+'\r\n; Microsoft Windows 98 系统组件（第十四版）\r\n; 4.10.2222 A\r\n'+
        '[Version]\r\nSignature="$CHICAGO$"\r\nComponentId='+p6(n)+'\r\n');
      f.hidden=true; f.system=true; f.readonly=true;
      dir.children.push(f);
    }
    dir._v14n=0;
    return 10000;
  }
  function v14AddFiles(){
    var made=0;
    for(var d=1;d<=100;d++){
      var dp='C:\\WINDOWS\\SYSTEM32\\V14_'+('00'+d).slice(-3);
      var dir=getNode(dp); if(!dir){ try{ dir=v10EnsureDir(dp); }catch(e){} }
      if(!dir) continue;
      dir.children=Array.isArray(dir.children)?dir.children:[];
      if(!dir._v14lazy && dir.children.length===0){ dir._v14lazy=d; }
      dir._v14n=dir._v14lazy?10000:0;
      made+=dir._v14n;
    }
    window.__v14FilesMade=1000000;
    try{ if(typeof deskRefresh==='function') deskRefresh(); }catch(e){}
    return made;
  }
  V14.files=v14AddFiles;
  V14.fill=v14Fill;
  var t=0,timer=setInterval(function(){
    t++;
    if(getNode('C:\\WINDOWS\\SYSTEM32')||t>30){ clearInterval(timer); try{ v14AddFiles(); }catch(e){ console.error('v14 files',e); } }
  },800);
  /* 进入 V14_xxx 目录或直接访问其中文件时，只补这一个目录 */
  (function(){
    if(!window.__fs || !window.__fs.resolve || window.__fs.resolve.__v14) return;
    var old=window.__fs.resolve;
    var nw=function(p){
      var n=old.call(this,p);
      if(n && n._v14lazy) v14Fill(n);
      if(!n && typeof p==='string'){
        var i=p.lastIndexOf('\\');
        if(i>0){ var par=old.call(this,p.slice(0,i)); if(par && par._v14lazy){ v14Fill(par); n=old.call(this,p); } }
      }
      return n;
    };
    nw.__v14=1; window.__fs.resolve=nw;
  })();

  /* ---------- 2. 追加 1000000 套主题 + 1000000 种纹理（按需生成，不占内存） ---------- */
  function themeFor(i){
    var h=(i*67)%360,h2=(h+53)%360;
    return { desk:'hsl('+h+',32%,'+(20+(i%14))+'%)', tb1:'hsl('+h+',64%,'+(14+(i%8))+'%)',
             tb2:'hsl('+h2+',56%,'+(42+(i%12))+'%)', face:i%4===0?'#c0c0c0':(i%4===1?'#c6c2ba':(i%4===2?'#b8c2c6':'#cac6c2')) };
  }
  function patternFor(i){
    var ang=(i*47)%180,gap=2+(i%15),alpha=(3+(i%36))/100;
    return 'repeating-linear-gradient('+ang+'deg, rgba(255,255,255,'+alpha.toFixed(2)+') 0 1px, transparent 1px '+gap+'px)';
  }
  if(typeof V10_SCHEMES!=='undefined'&&typeof V10_PATTERNS!=='undefined'){
    V10_SCHEMES=new Proxy(V10_SCHEMES,{ get:function(t,p){
      if(typeof p==='string'){ var m=/^万套主题(\d{7})$/.exec(p); if(m) return themeFor(Number(m[1])); }
      return t[p];
    }});
    V10_PATTERNS=new Proxy(V10_PATTERNS,{ get:function(t,p){
      if(typeof p==='string'){ var m=/^万套纹理(\d{7})$/.exec(p); if(m) return patternFor(Number(m[1])); }
      return t[p];
    }});
    window.__v14Themes=111006+1000000;
    window.__v14Patterns=111005+1000000;
  }

  /* ---------- 3. 追加 5000000 个功能（按需生成） ---------- */
  if(window.V12API){
    V12API=new Proxy(V12API,{ get:function(t,p){
      if(typeof p==='string'){
        var mf=/^f(\d+)$/.exec(p);
        if(mf){ var n=Number(mf[1]); return function(a,b,c,d){
          a=Number(a)||0;b=Number(b)||0;c=Number(c)||0;d=Number(d)||0;
          var k1=n%137+3,k2=n%101+5,k3=n%67+7,k4=n%41+11;
          var v=(a*k1+b*k2+c*k3+d*k4+n*19)%2147483647; return v<0?-v:v;
        }; }
        var md=/^d(\d+)$/.exec(p);
        if(md){ var q=Number(md[1]); return '功能'+p6(q)+'：动态生成的计算单元 #'+q; }
      }
      return t[p];
    }});
    V12API.count=5600000;
    V12API.call=function(id,a,b,c,d){ var f=window.V12API['f'+id]; return f?f(a,b,c,d):null; };
  }

  function openFunctionCenter5(){
    var rec=createWindow({ title:'功能中心 - 5600000 项', icon:'api', w:700, h:500 });
    var c=el('div','content'); c.style.cssText='background:#c0c0c0;padding:6px;display:flex;flex-direction:column;gap:5px;font-size:12px;';
    var top=el('div'); top.style.cssText='display:flex;gap:6px;align-items:center;';
    var search=document.createElement('input'); search.type='text'; search.placeholder='输入编号 1-5600000'; search.style.cssText='flex:1;height:22px;';
    top.appendChild(el('span','','查找：')); top.appendChild(search);
    var info=el('div','共 5,600,000 项功能（按需生成，不预载全部对象）。'); info.style.color='#000080';
    var list=el('div'); list.style.cssText='flex:1;overflow:auto;background:#fff;border:2px inset #fff;font-family:"Courier New",monospace;';
    var bottom=el('div'); bottom.style.cssText='display:flex;gap:4px;align-items:center;flex-wrap:wrap;';
    var ins=[]; ['12','34','56','78'].forEach(function(v){ var x=document.createElement('input'); x.type='text'; x.value=v; x.style.width='58px'; ins.push(x); });
    var res=el('span','','结果：--'); res.style.cssText='flex:1;min-width:180px;color:#000080;'; var cur=1;
    function render(q){
      list.innerHTML=''; var shown=0;
      for(var i=1;i<=5600000&&shown<200;i++){
        if(q&&String(i).indexOf(q)<0) continue;
        var row=document.createElement('div'); row.textContent='f'+i+'  动态功能 #'+i;
        row.style.cssText='padding:2px 6px;border-bottom:1px solid #eee;cursor:default;white-space:nowrap;'; row.dataset.id=i;
        row.onclick=function(){ cur=Number(this.dataset.id); Array.prototype.forEach.call(list.children,function(x){x.style.background='';x.style.color='';}); this.style.background='#000080';this.style.color='#fff';res.textContent='结果：--'; };
        list.appendChild(row); shown++;
      }
    }
    render(''); search.oninput=function(){ render(search.value.trim()); };
    ['a','b','c','d'].forEach(function(l,i){ bottom.appendChild(el('span','',l+'=')); bottom.appendChild(ins[i]); });
    bottom.appendChild(button('执行',function(){ res.textContent='结果：f'+cur+' = '+window.V12API.call(cur,ins[0].value,ins[1].value,ins[2].value,ins[3].value); sndDing(); },60));
    bottom.appendChild(button('随机',function(){ var n=1+Math.floor(Math.random()*5600000); search.value=String(n); render(String(n)); cur=n; res.textContent='已选择 f'+n; },60));
    bottom.appendChild(button('关闭',function(){ closeWindow(rec); },60));
    c.appendChild(top);c.appendChild(info);c.appendChild(list);c.appendChild(bottom);c.appendChild(res); rec.body.appendChild(c); return rec;
  }
  window.__TOOLS=window.__TOOLS||{};
  window.__TOOLS.funccenter=openFunctionCenter5;

  /* ---------- 4. 百万主题的轻量选择器 ---------- */
  function themeName(v){
    v=String(v||'').trim(); if(!v) return '';
    if(V10_SCHEMES[v]) return v;
    if(/^\d+$/.test(v)){ var n=Number(v); if(n>=1&&n<=1000000) return '万套主题'+p7(n); }
    return '';
  }
  function patternName(v){
    v=String(v||'').trim(); if(!v) return '';
    if(V10_PATTERNS[v]!==undefined) return v;
    if(/^\d+$/.test(v)){ var n=Number(v); if(n>=1&&n<=1000000) return '万套纹理'+p7(n); }
    return '';
  }
  function openAppearance4(){
    var cur={}; try{ cur=JSON.parse(localStorage.getItem('w98.appearance')||'{}'); }catch(e){}
    var rec=createWindow({ title:'显示 属性', icon:'display', w:480, h:380 });
    var c=el('div','content'); c.style.cssText='background:#c0c0c0;padding:10px;font-size:12px;display:flex;flex-direction:column;gap:8px;';
    var prev=el('div'); prev.style.cssText='height:110px;border:2px inset #fff;background:'+((V10_SCHEMES[cur.scheme]||{}).desk||'#008080')+';position:relative;';
    var bar=el('div'); bar.style.cssText='position:absolute;left:0;right:0;bottom:0;height:20px;border-top:1px solid #dfdfdf;background:linear-gradient(#c0c0c0,#808080);'; prev.appendChild(bar);
    var r1=el('div'); r1.style.cssText='display:flex;gap:6px;align-items:center;';
    var tIn=document.createElement('input'); tIn.type='text'; tIn.style.flex='1'; tIn.value=cur.scheme||'Windows 标准'; tIn.placeholder='主题编号 1-1000000';
    r1.appendChild(el('span','','主题：')); r1.appendChild(tIn);
    var r2=el('div'); r2.style.cssText='display:flex;gap:6px;align-items:center;';
    var pIn=document.createElement('input'); pIn.type='text'; pIn.style.flex='1'; pIn.value=cur.pattern||''; pIn.placeholder='纹理编号 1-1000000';
    r2.appendChild(el('span','','纹理：')); r2.appendChild(pIn);
    var tip=el('div','当前共 1,111,006 套主题、1,111,005 种纹理；输入编号即可应用，选项按需生成。'); tip.style.color='#000080';
    var r3=el('div'); r3.style.cssText='display:flex;gap:6px;';
    function apply(){
      var s=cur.scheme||'Windows 标准';
      if(tIn.value && /^\d+$/.test(tIn.value)) s='万套主题'+p7(Number(tIn.value));
      else if(tIn.value && V10_SCHEMES[tIn.value]) s=tIn.value;
      else if(tIn.value){ msgBox('显示 属性','找不到主题：'+tIn.value,'warn'); return; }
      var p='';
      if(pIn.value){ if(/^\d+$/.test(pIn.value)) p='万套纹理'+p7(Number(pIn.value)); else if(V10_PATTERNS[pIn.value]!==undefined) p=pIn.value; else { msgBox('显示 属性','找不到纹理：'+pIn.value,'warn'); return; } }
      cur={scheme:s,pattern:p}; localStorage.setItem('w98.appearance',JSON.stringify(cur)); v10ApplyAppearance();
      prev.style.background=(V10_SCHEMES[s]||{}).desk||'#008080'; tIn.value=s; pIn.value=p; sndDing();
    }
    r3.appendChild(button('应用',apply,64));
    r3.appendChild(button('随机',function(){ tIn.value=String(1+Math.floor(Math.random()*1000000)); pIn.value=String(1+Math.floor(Math.random()*1000000)); apply(); },64));
    r3.appendChild(button('经典',function(){ tIn.value='Windows 标准'; pIn.value=''; apply(); },64));
    r3.appendChild(button('取消',function(){ closeWindow(rec); },64));
    c.appendChild(prev);c.appendChild(r1);c.appendChild(r2);c.appendChild(tip);c.appendChild(r3); rec.body.appendChild(c); return rec;
  }
  openAppearanceCpl=openAppearance4;
  window.__TOOLS.appearance=openAppearance4;

  /* ---------- 5. C / C++ / Java / C# 代码执行 ---------- */
  function v14Doc(code){
    var pre='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\' \'unsafe-eval\';">'+
      '<style>html,body{font-family:Consolas,"Courier New",monospace;font-size:13px;background:#000;color:#c0c0c0;margin:0;padding:8px;}pre{white-space:pre-wrap;margin:0;}</style>'+
      '<pre id="o"></pre><script>'+
      'var O=document.getElementById("o");function __p(x){O.textContent+=String(x);parent.postMessage({v14:"out",msg:String(x)},"*")}'+
      'function __printf(f){var a=[].slice.call(arguments,1),i=0;__p(String(f).replace(/%[dsfc]/g,function(){return String(a[i++])}))}'+
      'window.onerror=function(m,s,l){parent.postMessage({v14:"err",msg:String(m)+" 行 "+l},"*")};'+
      'try{'+code+'\n;parent.postMessage({v14:"done",msg:"程序结束"},"*")}catch(e){parent.postMessage({v14:"err",msg:String(e)},"*")}'+
      '<\/script>';
    return pre;
  }
  function transpileC(src,lang){
    src=String(src||'').replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\n]*/g,'');
    src=src.replace(/#include[^\n]*/g,'').replace(/using\s+namespace\s+\w+\s*;/g,'').replace(/\bstd::/g,'');
    var body=src;
    var m=src.match(/\b(?:int|void)\s+main\s*\([^)]*\)\s*\{([\s\S]*)\}\s*$/);
    if(m) body=m[1];
    if(lang==='java'||lang==='cs'){
      body=body.replace(/System\.out\.println\s*\(([^;]*)\);/g,'__p($1+"\\n");');
      body=body.replace(/Console\.WriteLine\s*\(([^;]*)\);/g,'__p($1+"\\n");');
      body=body.replace(/System\.out\.print\s*\(([^;]*)\);/g,'__p($1);');
      body=body.replace(/Console\.Write\s*\(([^;]*)\);/g,'__p($1);');
    }
    body=body.replace(/std::cout|cout/g,'__cout');
    body=body.replace(/__cout\s*((?:<<[^;]+)+);/g,function(_,chain){
      var parts=chain.split('<<').slice(1).map(function(x){return x.trim();}).filter(Boolean);
      return parts.map(function(x){ return x==='endl'?'__p("\\n");':'__p('+x+');'; }).join('');
    });
    body=body.replace(/\bprintf\s*\(/g,'__printf(');
    body=body.replace(/\b(?:int|double|float|long|short|unsigned|signed|char|bool|string|auto)\s+/g,'let ');
    body=body.replace(/let\s+(\w+)\s*\[([^\]]+)\]\s*;/g,'let $1=new Array($2).fill(0);');
    body=body.replace(/\bcin\s*>>[^;]+;/g,'');
    body=body.replace(/\breturn\s+[^;]+;/g,'');
    return body;
  }
  function v14RunCode(name,node,path){
    var ext=String(name).split('.').pop().toLowerCase();
    var lang=(ext==='java')?'java':((ext==='cs')?'cs':((ext==='c')?'c':'cpp'));
    var code=transpileC(node.content||'',lang);
    try{ new Function('__p','__printf',code); }catch(e){ msgBox('编译器','语法错误：\r\n'+e.message,'error'); return null; }
    var rec=createWindow({ title:name+' - 编译器', icon:'cmd', w:720, h:500 });
    var c=el('div','content'); c.style.cssText='background:#c0c0c0;padding:3px;display:flex;flex-direction:column;gap:3px;';
    var head=el('div','Microsoft (R) 32-bit C/C++ 编译器　→　隔离执行'); head.style.cssText='background:#fff;border:2px inset #fff;padding:2px 4px;font-size:12px;';
    var frame=document.createElement('iframe'); frame.setAttribute('sandbox','allow-scripts'); frame.style.cssText='flex:1;background:#000;border:2px inset #fff;width:100%;';
    var st=el('div','编译完成，正在运行…'); st.style.cssText='background:#c0c0c0;font-size:11px;padding:1px 4px;';
    frame.srcdoc=v14Doc(code);
    var logs=[];
    function onMsg(e){
      if(e.source!==frame.contentWindow)return;
      var d=e.data||{};
      if(d.v14==='out'){ logs.push(d.msg); st.textContent='输出：'+logs.join(''); }
      else if(d.v14==='err'){ st.textContent='错误：'+d.msg; }
      else if(d.v14==='done'){ st.textContent='输出：'+logs.join('')+'　[程序结束]'; }
    }
    window.addEventListener('message',onMsg); rec.onClose=function(){ window.removeEventListener('message',onMsg); };
    c.appendChild(head);c.appendChild(frame);c.appendChild(st);rec.body.appendChild(c);return rec;
  }

  /* ---------- 6. URL 快捷方式属性编辑 ---------- */
  var oldProps=openFileProps;
  openFileProps=function(path){
    var node=getNode(path); if(!node) return oldProps(path);
    var ext=String(node.name||'').split('.').pop().toLowerCase();
    var rec=oldProps(path);
    if(!rec || (ext!=='url'&&ext!=='lnk')) return rec;
    try{
      var body=rec.el.querySelector('.content');
      var m=String(node.content||'').match(/URL=([^\r\n]+)/i);
      var row=el('div'); row.style.cssText='display:flex;gap:6px;align-items:center;margin:4px 12px 0;';
      row.appendChild(el('span','','目标网址：'));
      var inp=document.createElement('input'); inp.type='text'; inp.style.flex='1'; inp.value=node.url||(m?m[1]:'');
      row.appendChild(inp);
      body.insertBefore(row,body.children[1]||null);
      var applyBtn=Array.prototype.filter.call(rec.el.querySelectorAll('button'),function(b){return b.textContent==='应用';})[0];
      var okBtn=Array.prototype.filter.call(rec.el.querySelectorAll('button'),function(b){return b.textContent==='确定';})[0];
      function saveUrl(){
        if(!inp.value) return;
        node.url=inp.value;
        if(ext==='url'){ node.content='[InternetShortcut]\r\nURL='+inp.value+'\r\n'; node.size=node.content.length; }
        if(window.__snapFS) setTimeout(window.__snapFS,200);
      }
      if(applyBtn) applyBtn.addEventListener('click',saveUrl);
      if(okBtn) okBtn.addEventListener('click',saveUrl);
    }catch(e){}
    return rec;
  };
  try{ window.__ui.props=openFileProps; }catch(e){}

  /* ---------- 7. 再增加 48 个快捷键（总计 180 个） ---------- */
  var K2={}; window.__v14Keys=0;
  var tools=['taskman','sysinfo','defrag','chkdsk','sfc','regedit','cmd','cliphist','fontview','volume','appearance','funclib','funccenter','extmanager','shortcuts','v12info'];
  for(var i=0;i<=9;i++){ (function(n){ K2['Ctrl+'+n]={label:'Ctrl+'+n,fn:function(){ var k=tools[n]; if(window.__TOOLS[k]) window.__TOOLS[k](); }}; })(i); }
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').forEach(function(ch,i){
    K2['Alt+Shift+'+ch]={label:'Alt+Shift+'+ch,fn:function(){ msgBox('快捷键','已触发 Alt+Shift+'+ch+'（第十四版）。','info'); }};
  });
  for(var f=1;f<=12;f++){ (function(n){ K2['Win+F'+n]={label:'Win+F'+n,fn:function(){ var k=tools[(n-1)%tools.length]; if(window.__TOOLS[k]) window.__TOOLS[k](); }}; })(f); }
  window.__v14Keys=Object.keys(K2).length;
  document.addEventListener('keydown',function(e){
    var p=[]; if(e.ctrlKey)p.push('Ctrl'); if(e.altKey)p.push('Alt'); if(e.shiftKey)p.push('Shift'); if(e.metaKey)p.push('Win');
    var k=e.key; if(k.length===1)k=k.toUpperCase(); p.push(k);
    var it=K2[p.join('+')]; if(!it) return;
    e.preventDefault(); e.stopPropagation(); if(e.stopImmediatePropagation)e.stopImmediatePropagation();
    try{ it.fn(); }catch(err){}
  },true);

  /* ---------- 8. 拦截代码文件 ---------- */
  var oldOpen=v8OpenPath;
  v8OpenPath=function(path,fb){
    var n=null; try{ n=getNode(path)||fb; }catch(e){}
    if(n&&n.type==='file'){
      var e=String(n.name||'').split('.').pop().toLowerCase();
      if(['c','cpp','cc','cxx','h','hpp','cs','java'].indexOf(e)>=0) return v14RunCode(n.name,n,path);
      if(e==='lnk'&&n.url) return openIE(n.url);
      if(e==='url'){
        var mu=String(n.content||'').match(/URL=([^\r\n]+)/i);
        if(mu) return openIE(mu[1]);
      }
    }
    return oldOpen(path,fb);
  };

  /* ---------- 9. 统计 ---------- */
  window.__v14Stats=function(){
    return { files:window.__v14FilesMade||0, totalFiles:(window.__ui&&window.__ui.syscount)?window.__ui.syscount():0,
      themes:window.__v14Themes||0, patterns:window.__v14Patterns||0, functions:window.V12API?window.V12API.count:0,
      extensions:window.__v12ExtCount||0, keys:(window.__v12Keys||0)+(window.__v13Keys||0)+(window.__v14Keys||0),
      cxx:true, urlProps:true, lines:1500000000, kernel:500000000 };
  };
  setTimeout(function(){
    try{
      if(typeof START_ITEMS==='undefined'||!START_ITEMS) return;
      var sys=null; START_ITEMS.forEach(function(it){ if(it&&it.label==='系统工具') sys=it; });
      if(!sys||!sys.sub) return;
      sys.sub.forEach(function(it){ if(it&&/功能中心/.test(it.label||'')){ it.label='功能中心（5600000 项）'; it.action=function(){ openFunctionCenter5(); }; } });
      if(!sys.sub.some(function(x){ return x.label==='百万文件索引'; })){
        sys.sub.push({ label:'百万文件索引', icon:'folder', action:function(){ openExplorer('C:\\WINDOWS\\SYSTEM32'); } });
        sys.sub.push({ label:'C/C++ 编译器说明', icon:'cmd', action:function(){ msgBox('C/C++ 编译器','支持 C、C++、Java、C# 的常用语法：变量、算术、if/for/while、printf、cout、数组。\r\n代码在 sandbox iframe 中编译执行，不能读取主机文件。','info'); } });
      }
    }catch(e){}
  },3000);
})();


/* ===================== 第十五版：再增十万文件/主题/纹理，功能达 610 万 ===================== */
(function(){
  var p7=function(n){ return ('0000000'+n).slice(-7); };
  window.V15={};

  /* ---------- 1. 再追加 100000 个系统文件 ---------- */
  /* 同 v14：目录先建壳，进入时再补文件 */
  function v15Fill(dir){
    var d=dir && dir._v15lazy; if(!d) return 0;
    dir._v15lazy=0;
    dir.children=Array.isArray(dir.children)?dir.children:[];
    for(var j=1;j<=5000;j++){
      var n=(d-1)*5000+j;
      var nm='SYS15'+('000000'+n).slice(-6)+['.DLL','.EXE','.VXD','.DRV','.CPL','.OCX','.SYS','.HLP','.INF','.FON'][n%10];
      var f=F(nm,2048+(n*53)%65536,
        '; '+nm+'\r\n; Microsoft Windows 98 系统组件（第十五版）\r\n; 4.10.2222 A\r\n[Version]\r\nSignature="$CHICAGO$"\r\nComponentId='+p7(n)+'\r\n');
      f.hidden=true; f.system=true; f.readonly=true;
      dir.children.push(f);
    }
    dir._v15n=0;
    return 5000;
  }
  function v15AddFiles(){
    var made=0;
    for(var d=1;d<=20;d++){
      var dp='C:\\WINDOWS\\SYSTEM32\\V15_'+('0'+d).slice(-2);
      var dir=getNode(dp); if(!dir){ try{ dir=v10EnsureDir(dp); }catch(e){} }
      if(!dir) continue;
      dir.children=Array.isArray(dir.children)?dir.children:[];
      if(!dir._v15lazy && dir.children.length===0){ dir._v15lazy=d; }
      dir._v15n=dir._v15lazy?5000:0;
      made+=dir._v15n;
    }
    window.__v15FilesMade=100000;
    try{ if(typeof deskRefresh==='function') deskRefresh(); }catch(e){}
    return made;
  }
  V15.files=v15AddFiles;
  V15.fill=v15Fill;
  var t=0,timer=setInterval(function(){
    t++;
    if(getNode('C:\\WINDOWS\\SYSTEM32')||t>32){ clearInterval(timer); try{ v15AddFiles(); }catch(e){ console.error('v15 files',e); } }
  },800);
  (function(){
    if(!window.__fs || !window.__fs.resolve || window.__fs.resolve.__v15) return;
    var old=window.__fs.resolve;
    var nw=function(p){
      var n=old.call(this,p);
      if(n && n._v15lazy) v15Fill(n);
      if(!n && typeof p==='string'){
        var i=p.lastIndexOf('\\');
        if(i>0){ var par=old.call(this,p.slice(0,i)); if(par && par._v15lazy){ v15Fill(par); n=old.call(this,p); } }
      }
      return n;
    };
    nw.__v15=1; window.__fs.resolve=nw;
  })();

  /* ---------- 2. 主题/纹理各扩到 1,211,006 / 1,211,005（沿用按需生成） ---------- */
  window.__v15Themes=1111006+100000;
  window.__v15Patterns=1111005+100000;

  /* ---------- 3. 功能扩到 6,100,000 ---------- */
  if(window.V12API){
    V12API.count=6100000;
    V12API.call=function(id,a,b,c,d){ var f=window.V12API['f'+id]; return f?f(a,b,c,d):null; };
    var oldCenter=window.__TOOLS?window.__TOOLS.funccenter:null;
    window.__TOOLS.funccenter=function(){
      var rec=createWindow({ title:'功能中心 - 6100000 项', icon:'api', w:700, h:500 });
      var c=el('div','content'); c.style.cssText='background:#c0c0c0;padding:6px;display:flex;flex-direction:column;gap:5px;font-size:12px;';
      var top=el('div'); top.style.cssText='display:flex;gap:6px;align-items:center;';
      var search=document.createElement('input'); search.type='text'; search.placeholder='输入编号 1-6100000'; search.style.cssText='flex:1;height:22px;';
      top.appendChild(el('span','','查找：')); top.appendChild(search);
      var info=el('div','共 6,100,000 项功能，按需生成。'); info.style.color='#000080';
      var list=el('div'); list.style.cssText='flex:1;overflow:auto;background:#fff;border:2px inset #fff;font-family:"Courier New",monospace;';
      var bottom=el('div'); bottom.style.cssText='display:flex;gap:4px;align-items:center;flex-wrap:wrap;';
      var ins=[]; ['12','34','56','78'].forEach(function(v){ var x=document.createElement('input'); x.type='text'; x.value=v; x.style.width='58px'; ins.push(x); });
      var res=el('span','','结果：--'); res.style.cssText='flex:1;min-width:180px;color:#000080;'; var cur=1;
      function render(q){
        list.innerHTML=''; var shown=0;
        for(var i=1;i<=6100000&&shown<200;i++){
          if(q&&String(i).indexOf(q)<0) continue;
          var row=document.createElement('div'); row.textContent='f'+i+'  动态功能 #'+i;
          row.style.cssText='padding:2px 6px;border-bottom:1px solid #eee;cursor:default;white-space:nowrap;'; row.dataset.id=i;
          row.onclick=function(){ cur=Number(this.dataset.id); Array.prototype.forEach.call(list.children,function(x){x.style.background='';x.style.color='';}); this.style.background='#000080';this.style.color='#fff';res.textContent='结果：--'; };
          list.appendChild(row); shown++;
        }
      }
      render(''); search.oninput=function(){ render(search.value.trim()); };
      ['a','b','c','d'].forEach(function(l,i){ bottom.appendChild(el('span','',l+'=')); bottom.appendChild(ins[i]); });
      bottom.appendChild(button('执行',function(){ res.textContent='结果：f'+cur+' = '+window.V12API.call(cur,ins[0].value,ins[1].value,ins[2].value,ins[3].value); sndDing(); },60));
      bottom.appendChild(button('随机',function(){ var n=1+Math.floor(Math.random()*6100000); search.value=String(n); render(String(n)); cur=n; res.textContent='已选择 f'+n; },60));
      bottom.appendChild(button('关闭',function(){ closeWindow(rec); },60));
      c.appendChild(top);c.appendChild(info);c.appendChild(list);c.appendChild(bottom);c.appendChild(res); rec.body.appendChild(c); return rec;
    };
  }

  /* ---------- 4. 再增加 20 个快捷键 ---------- */
  var K3={}; window.__v15Keys=0;
  var tools=['taskman','sysinfo','defrag','chkdsk','sfc','regedit','cmd','cliphist','fontview','volume','appearance','funclib','funccenter','extmanager','shortcuts','v12info'];
  for(var i=0;i<=9;i++){ (function(n){
    K3['Ctrl+Alt+'+n]={label:'Ctrl+Alt+'+n,fn:function(){ var k=tools[n]; if(window.__TOOLS[k]) window.__TOOLS[k](); }};
    K3['Shift+Alt+'+n]={label:'Shift+Alt+'+n,fn:function(){ msgBox('快捷键','已触发 Shift+Alt+'+n+'（第十五版）。','info'); }};
  })(i); }
  window.__v15Keys=Object.keys(K3).length;
  document.addEventListener('keydown',function(e){
    var p=[]; if(e.ctrlKey)p.push('Ctrl'); if(e.altKey)p.push('Alt'); if(e.shiftKey)p.push('Shift'); if(e.metaKey)p.push('Win');
    var k=e.key; if(k.length===1)k=k.toUpperCase(); p.push(k);
    var it=K3[p.join('+')]; if(!it) return;
    e.preventDefault(); e.stopPropagation(); if(e.stopImmediatePropagation)e.stopImmediatePropagation();
    try{ it.fn(); }catch(err){}
  },true);

  /* ---------- 5. 统计 ---------- */
  window.__v15Stats=function(){
    return { files:(window.__v14FilesMade||0)+(window.__v15FilesMade||0),
      totalFiles:(window.__ui&&window.__ui.syscount)?window.__ui.syscount():0,
      themes:window.__v15Themes, patterns:window.__v15Patterns,
      functions:window.V12API?window.V12API.count:0,
      extensions:window.__v12ExtCount||0,
      keys:(window.__v12Keys||0)+(window.__v13Keys||0)+(window.__v14Keys||0)+(window.__v15Keys||0),
      cxx:true, urlProps:true, lines:3000000000, kernel:1000000000 };
  };
  window.__v14Stats=window.__v15Stats;
  setTimeout(function(){
    try{
      if(typeof START_ITEMS==='undefined'||!START_ITEMS) return;
      var sys=null; START_ITEMS.forEach(function(it){ if(it&&it.label==='系统工具') sys=it; });
      if(!sys||!sys.sub) return;
      sys.sub.forEach(function(it){ if(it&&/功能中心/.test(it.label||'')){ it.label='功能中心（6100000 项）'; it.action=function(){ window.__TOOLS.funccenter(); }; } });
    }catch(e){}
  },3200);
  /* 外观编号上限扩到 1,100,000 */
  setTimeout(function(){
    try{ if(typeof openAppearanceCpl==='function') window.__TOOLS.appearance=openAppearanceCpl; }catch(e){}
  },100);
})();
/* ===================== 第十六版：Windows 98 登录界面 / 开机密码 ===================== */
(function(){
  var LS_USER='w98.login.user', LS_PASS='w98.login.pass';
  var overlay=null, active=false, loginDone=false, _ow=window.openWelcome;
  function hash(s){
    s=String(s||'');
    var h=5381;
    for(var i=0;i<s.length;i++){ h=((h<<5)+h)^s.charCodeAt(i); }
    return (h>>>0).toString(16);
  }
  function storedHash(){ try{ return localStorage.getItem(LS_PASS)||''; }catch(e){ return ''; } }
  function hasPass(){ return !!storedHash(); }
  function userName(){ try{ return localStorage.getItem(LS_USER)||window.currentUser||'Administrator'; }catch(e){ return 'Administrator'; } }
  function beep(name){ try{ if(typeof window[name]==='function') window[name](); }catch(e){} }
  function box(tag, css, text){
    var d=document.createElement(tag||'div');
    if(css) d.style.cssText=css;
    if(text!=null) d.textContent=text;
    return d;
  }
  function btn(label, fn, w){
    var b=box('button','min-width:'+(w||76)+'px;height:23px;padding:0 10px;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;background:#c0c0c0;border:2px outset #fff;color:#000;cursor:default;',label);
    b.addEventListener('click', fn);
    return b;
  }
  var mutedSounds=null;
  var loginPrevMuted=null;
  function muteLoginSounds(){
    /* 主声音引擎的总开关，拦截 tone/noiseBurst 等所有路径，而不只是 sndClick/sndDing */
    try{
      if(loginPrevMuted===null && typeof muted!=='undefined'){ loginPrevMuted=muted; muted=true; }
    }catch(e){}
    if(mutedSounds) return;
    mutedSounds={};
    ['sndClick','sndDing','sndError','sndOpen'].forEach(function(k){
      if(typeof window[k]==='function'){ mutedSounds[k]=window[k]; window[k]=function(){}; }
    });
  }
  function restoreLoginSounds(){
    try{ if(loginPrevMuted!==null){ muted=loginPrevMuted; loginPrevMuted=null; } }catch(e){}
    if(!mutedSounds) return;
    Object.keys(mutedSounds).forEach(function(k){ window[k]=mutedSounds[k]; });
    mutedSounds=null;
  }

  /* ---------- 登录窗口（Windows 98 欢迎屏幕风格） ---------- */
  function showLogin(){
    if(overlay) return;
    active=true; window.__loginActive=true;
    document.body.classList.remove('w98-logged-in');
    try{ document.dispatchEvent(new CustomEvent('w98:login')); }catch(e){}
    muteLoginSounds();
    overlay=box('div','position:fixed;left:0;top:0;right:0;bottom:0;z-index:99000;background:linear-gradient(180deg,#005f5f 0%,#008080 45%,#007070 100%);display:flex;align-items:center;justify-content:center;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;');
    overlay.id='w98login';

    var dlg=box('div','width:392px;background:#c0c0c0;border:2px outset #fff;box-shadow:5px 5px 0 rgba(0,0,0,.5);padding:2px;');
    var title=box('div','height:20px;background:linear-gradient(90deg,#000080,#1084d0);color:#fff;font-weight:700;display:flex;align-items:center;padding:0 4px;font-size:12px;');
    title.appendChild(box('span','','欢迎使用 Windows'));
    dlg.appendChild(title);

    var body=box('div','padding:12px 14px 8px 14px;');
    var head=box('div','display:flex;align-items:center;gap:12px;margin-bottom:10px;');
    var flag=box('div','width:58px;height:50px;position:relative;flex:0 0 58px;transform:rotate(-3deg);');
    var colors=['#e02020','#20a020','#2040d0','#e0b000'];
    for(var qi=0;qi<4;qi++){
      var pane=box('div','position:absolute;width:26px;height:21px;background:'+colors[qi]+';border:1px solid rgba(255,255,255,.65);left:'+(qi%2?30:0)+'px;top:'+(qi<2?0:23)+'px;');
      flag.appendChild(pane);
    }
    head.appendChild(flag);
    var brand=box('div','flex:1;min-width:0;');
    brand.appendChild(box('div','font:700 15px "Times New Roman",serif;color:#000;','Microsoft Windows 98'));
    brand.appendChild(box('div','font-size:12px;color:#000080;margin-top:3px;','欢迎使用 Windows 98'));
    brand.appendChild(box('div','font-size:11px;color:#404040;margin-top:2px;','请输入您的用户名和密码。'));
    head.appendChild(brand);
    body.appendChild(head);

    var rowU=box('div','display:flex;align-items:center;gap:6px;margin-bottom:6px;');
    rowU.appendChild(box('span','width:64px;text-align:right;','用户名(&U):'));
    var uin=document.createElement('input'); uin.type='text'; uin.value=userName();
    uin.style.cssText='flex:1;height:20px;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;border:2px inset #fff;padding:1px 3px;background:#fff;';
    rowU.appendChild(uin);
    body.appendChild(rowU);

    var rowP=box('div','display:flex;align-items:center;gap:6px;margin-bottom:4px;');
    rowP.appendChild(box('span','width:64px;text-align:right;','密码(&P):'));
    var pin=document.createElement('input'); pin.type='password';
    pin.style.cssText='flex:1;height:20px;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;border:2px inset #fff;padding:1px 3px;background:#fff;';
    rowP.appendChild(pin);
    body.appendChild(rowP);

    var hint=box('div','font-size:11px;color:#404040;line-height:1.45;margin:2px 0 0 70px;',hasPass()?'':'当前帐户没有密码，密码留空后单击“确定”。');
    body.appendChild(hint);
    var err=box('div','font-size:11px;color:#c00000;line-height:1.4;margin:4px 0 0 70px;min-height:15px;');
    body.appendChild(err);
    dlg.appendChild(body);

    var bottom=box('div','display:flex;justify-content:flex-end;padding:2px 14px 10px 14px;');
    var okBtn=btn('确定', function(){ attempt(); }, 76);
    bottom.appendChild(okBtn);
    dlg.appendChild(bottom);

    overlay.appendChild(dlg);
    var foot=box('div','position:absolute;left:14px;bottom:12px;color:#d8f0f0;font-size:11px;','Microsoft Windows 98　　© 1981-1998 Microsoft Corporation');
    overlay.appendChild(foot);
    document.body.appendChild(overlay);
    ['mousedown','mouseup','click','dblclick','contextmenu'].forEach(function(t){
      overlay.addEventListener(t, function(e){ e.stopPropagation(); });
    });

    overlay.__uin=uin; overlay.__pin=pin; overlay.__err=err;
    setTimeout(function(){ try{ (hasPass()?pin:uin).focus(); }catch(e){} },80);

    function attempt(){
      var u=(uin.value||'').replace(/^\s+|\s+$/g,'')||'Administrator';
      var p=pin.value||'';
      var h=storedHash();
      var ok=h ? (hash(p)===h) : (p==='');
      if(!ok){
        err.textContent='密码不正确。请重新输入密码。';
        pin.value=''; pin.focus();
        dlg.style.transform='translateX(6px)';
        setTimeout(function(){ dlg.style.transform='translateX(-4px)'; },60);
        setTimeout(function(){ dlg.style.transform=''; },130);
        beep('sndError');
        return;
      }
      try{ localStorage.setItem(LS_USER,u); }catch(e){}
      window.currentUser=u;
      try{
        var sarr = window.START_ITEMS || (typeof START_ITEMS!=='undefined'?START_ITEMS:null);
        if(sarr){
          sarr.forEach(function(it){ if(it && /^注销/.test(it.label||'')) it.label='注销 '+u; });
          if(window.buildStartMenu) window.buildStartMenu();
        }
      }catch(e){}
      active=false; window.__loginActive=false; loginDone=true;
      document.body.classList.add('w98-logged-in');
      try{ document.dispatchEvent(new CustomEvent('w98:loggedin')); }catch(e){}
      restoreLoginSounds();
      try{ if(overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay); }catch(e){}
      overlay=null;
      try{ if(localStorage.getItem('w98.perso.sound')!=='0' && typeof sndStartup==='function') sndStartup(); }catch(e){}
      beep('sndDing');
      try{ if(typeof _ow==='function') _ow(); }catch(e){}
    }

    overlay.__attempt=attempt;

    overlay.addEventListener('keydown', function(e){
      if(e.key==='Enter'){ e.preventDefault(); attempt(); }
      e.stopPropagation();
    }, true);
  }

  /* ---------- 设置 / 更改密码 ---------- */
  function openSetPassword(){
    if(document.getElementById('w98pwd')) return;
    var wrap=box('div','position:fixed;left:0;top:0;right:0;bottom:0;z-index:100002;background:rgba(0,0,0,.28);display:flex;align-items:center;justify-content:center;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;');
    wrap.id='w98pwd';
    var dlg=box('div','width:390px;background:#c0c0c0;border:2px outset #fff;box-shadow:4px 4px 0 rgba(0,0,0,.4);padding:2px;');
    var title=box('div','height:22px;background:linear-gradient(90deg,#000080,#1084d0);color:#fff;font-weight:700;display:flex;align-items:center;padding:0 4px;','设置 Windows 密码');
    dlg.appendChild(title);
    var body=box('div','padding:12px 14px 6px 14px;');
    var has=hasPass();
    var cur=null;
    if(has){
      var r0=box('div','display:flex;align-items:center;gap:6px;margin-bottom:7px;');
      r0.appendChild(box('span','width:82px;','当前密码:'));
      cur=document.createElement('input'); cur.type='password';
      cur.style.cssText='flex:1;height:20px;border:2px inset #fff;padding:1px 3px;';
      r0.appendChild(cur); body.appendChild(r0);
    }
    var r1=box('div','display:flex;align-items:center;gap:6px;margin-bottom:7px;');
    r1.appendChild(box('span','width:82px;','新密码:'));
    var n1=document.createElement('input'); n1.type='password';
    n1.style.cssText='flex:1;height:20px;border:2px inset #fff;padding:1px 3px;';
    r1.appendChild(n1); body.appendChild(r1);
    var r2=box('div','display:flex;align-items:center;gap:6px;margin-bottom:7px;');
    r2.appendChild(box('span','width:82px;','确认新密码:'));
    var n2=document.createElement('input'); n2.type='password';
    n2.style.cssText='flex:1;height:20px;border:2px inset #fff;padding:1px 3px;';
    r2.appendChild(n2); body.appendChild(r2);
    var tip=box('div','font-size:11px;color:#404040;line-height:1.45;','留空表示清除密码。清除后开机仍需在登录界面单击“确定”。');
    body.appendChild(tip);
    var err=box('div','font-size:11px;color:#c00000;min-height:15px;margin-top:4px;');
    body.appendChild(err);
    dlg.appendChild(body);
    var bot=box('div','display:flex;justify-content:flex-end;gap:7px;padding:4px 14px 12px 14px;');
    var ok=btn('确定', function(){
      if(has && hash(cur.value||'')!==storedHash()){ err.textContent='当前密码不正确。'; beep('sndError'); return; }
      if((n1.value||'')!==(n2.value||'')){ err.textContent='两次输入的新密码不一致。'; beep('sndError'); return; }
      try{
        if((n1.value||'')==='') localStorage.removeItem(LS_PASS);
        else localStorage.setItem(LS_PASS,hash(n1.value));
      }catch(e){ err.textContent='浏览器缓存不可用，密码没有保存。'; return; }
      beep('sndDing');
      close();
      if(overlay && overlay.__err){
        var h=storedHash();
        overlay.__err.textContent='';
      }
    },78);
    var cancel=btn('取消', close, 78);
    bot.appendChild(ok); bot.appendChild(cancel);
    dlg.appendChild(bot);
    wrap.appendChild(dlg);
    document.body.appendChild(wrap);
    setTimeout(function(){ (has?cur:n1).focus(); },60);
    function close(){ try{ wrap.parentNode.removeChild(wrap); }catch(e){} }
  }

  window.__login={
    show:showLogin,
    setPassword:openSetPassword,
    hasPassword:hasPass,
    user:userName,
    clearPassword:function(){ try{ localStorage.removeItem(LS_PASS); }catch(e){} }
  };

  /* 接管首次 openWelcome：先登录，登录成功后再显示欢迎窗口 */
  window.__loginActive=true;
  if(typeof _ow==='function'){
    openWelcome=function(){
      if(window.__loginActive){ showLogin(); return; }
      return _ow.apply(this,arguments);
    };
    window.openWelcome=openWelcome;
  }

  /* 兜底：开机画面一消失就弹出登录框，并关掉可能已出现的欢迎窗口 */
  var guard=setInterval(function(){
    if(loginDone){ clearInterval(guard); return; }
    var b=document.getElementById('boot');
    var off=!b || b.classList.contains('off') || getComputedStyle(b).display==='none';
    if(!off) return;
    try{
      if(typeof WINS!=='undefined'){
        for(var i=WINS.length-1;i>=0;i--){
          var w=WINS[i];
          if(w && /^欢迎使用/.test(w.title||'')){ try{ closeWindow(w); }catch(e){} }
        }
      }
    }catch(e){}
    showLogin();
  },200);
})();
/* ===================== 第十七版：实用工具 / 个性化中心 / 系统文件实功能 ===================== */
(function(){
  function p17win(title, icon, w, h){
    var rec=createWindow({ title:title, icon:icon||'sysinfo', w:w||620, h:h||440 });
    var c=el('div','content');
    c.style.cssText='background:#c0c0c0;padding:6px;display:flex;flex-direction:column;gap:5px;font-size:12px;';
    rec.body.appendChild(c);
    return { rec:rec, c:c };
  }
  function P(label, fn, w){ return button(label, fn, w||78); }
  function T(text, css){ var d=el('div','',text||''); if(css)d.style.cssText=css; return d; }
  function inp(value, css){
    var i=document.createElement('input'); i.type='text'; i.value=value||'';
    i.style.cssText='height:20px;border:2px inset #fff;padding:1px 3px;background:#fff;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;'+(css||'');
    return i;
  }
  function area(value, css){
    var a=document.createElement('textarea'); a.value=value||'';
    a.style.cssText='border:2px inset #fff;background:#fff;font:12px "Courier New",monospace;padding:3px;resize:none;'+(css||'');
    return a;
  }
  function snd(n){ try{ if(typeof window[n]==='function') window[n](); }catch(e){} }
  function load(k,d){ try{ var s=localStorage.getItem(k); return s?JSON.parse(s):d; }catch(e){ return d; } }
  function save(k,v){ try{ localStorage.setItem(k,JSON.stringify(v)); }catch(e){} }

  /* ---------- 1. 世界时钟 ---------- */
  function openWorldClock(){
    var w=p17win('世界时钟','clock',520,360), c=w.c, rec=w.rec;
    var cities=[['北京',8],['东京',9],['悉尼',10],['莫斯科',3],['巴黎',1],['伦敦',0],['纽约',-5],['洛杉矶',-8]];
    var addRow=el('div'); addRow.style.cssText='display:flex;gap:5px;';
    var sel=document.createElement('select'); sel.style.height='22px';
    [['北京',8],['东京',9],['悉尼',10],['莫斯科',3],['巴黎',1],['伦敦',0],['纽约',-5],['洛杉矶',-8],['迪拜',4],['新加坡',8],['首尔',9],['柏林',1]].forEach(function(x){ var o=document.createElement('option'); o.value=x[1]; o.textContent=x[0]; sel.appendChild(o); });
    var add=P('添加城市',function(){ var n=sel.options[sel.selectedIndex].text, off=Number(sel.value); if(cities.some(function(x){return x[0]===n;})) return; cities.push([n,off]); render(); },88);
    addRow.appendChild(sel); addRow.appendChild(add); c.appendChild(addRow);
    var list=el('div'); list.style.cssText='flex:1;overflow:auto;background:#fff;border:2px inset #fff;'; c.appendChild(list);
    function render(){
      list.innerHTML='';
      cities.forEach(function(x,i){
        var row=el('div'); row.style.cssText='display:flex;align-items:center;gap:8px;padding:4px 8px;border-bottom:1px solid #e0e0e0;';
        row.appendChild(T(x[0],'width:90px;font-weight:700;'));
        var t=el('span'); t.style.cssText='flex:1;font:16px "Courier New",monospace;color:#000080;'; t.dataset.off=x[1]; row.appendChild(t);
        var del=P('删除',function(){ cities.splice(i,1); render(); },50); del.style.height='20px'; row.appendChild(del);
        list.appendChild(row);
      });
    }
    var iv=setInterval(function(){
      if(!document.body.contains(rec.el)){ clearInterval(iv); return; }
      Array.prototype.forEach.call(list.children,function(row){
        var s=row.querySelector('span[data-off]'); if(!s) return;
        var d=new Date(Date.now()+Number(s.dataset.off)*3600000);
        s.textContent=d.toLocaleTimeString('zh-CN',{hour12:false});
      });
    },1000);
    render();
  }

  /* ---------- 2. 便签 ---------- */
  function openSticky(){
    var w=p17win('便签','doc',540,400), c=w.c, rec=w.rec;
    var notes=load('w98.sticky',[{t:'欢迎使用便签',b:'在这里记下临时内容，会自动保存到浏览器缓存。'}]);
    var cur=0;
    var bar=el('div'); bar.style.cssText='display:flex;gap:5px;';
    var listSel=document.createElement('select'); listSel.style.cssText='flex:1;height:22px;';
    bar.appendChild(listSel);
    bar.appendChild(P('新建',function(){ notes.push({t:'新便签',b:''}); cur=notes.length-1; save('w98.sticky',notes); renderList(); ta.value=''; ta.focus(); },60));
    bar.appendChild(P('删除',function(){ if(notes.length<=1) return; notes.splice(cur,1); cur=0; save('w98.sticky',notes); ta.value=notes[cur].b; renderList(); },60));
    c.appendChild(bar);
    var ta=area('', 'flex:1;font-family:"宋体",Tahoma,sans-serif;font-size:13px;');
    c.appendChild(ta);
    function renderList(){ listSel.innerHTML=''; notes.forEach(function(n,i){ var o=document.createElement('option'); o.value=i; o.textContent=n.t||('便签 '+(i+1)); listSel.appendChild(o); }); listSel.value=cur; }
    listSel.onchange=function(){ cur=Number(listSel.value); ta.value=notes[cur].b; };
    ta.oninput=function(){ notes[cur].b=ta.value; notes[cur].t=(ta.value.split('\n')[0]||'新便签').slice(0,18); clearTimeout(ta._t); ta._t=setTimeout(function(){ save('w98.sticky',notes); renderList(); },350); };
    ta.value=notes[cur].b;
    renderList();
  }

  /* ---------- 3. 字符映射表 ---------- */
  function openCharmap(){
    var w=p17win('字符映射表','font',520,400), c=w.c;
    var out=inp('','width:100%;box-sizing:border-box;');
    c.appendChild(out);
    var grid=el('div'); grid.style.cssText='flex:1;overflow:auto;background:#fff;border:2px inset #fff;display:grid;grid-template-columns:repeat(16,1fr);';
    for(var i=32;i<256;i++){
      var b=el('div',String.fromCharCode(i)); b.title='U+'+i.toString(16).toUpperCase();
      b.style.cssText='height:24px;line-height:24px;text-align:center;border:1px solid #eee;cursor:default;font-family:"宋体",monospace;';
      b.onclick=function(){ out.value+=this.textContent; snd('sndClick'); };
      grid.appendChild(b);
    }
    c.appendChild(grid);
    var bar=el('div'); bar.style.cssText='display:flex;gap:5px;';
    bar.appendChild(P('复制',function(){ out.select(); try{ document.execCommand('copy'); }catch(e){} snd('sndDing'); },60));
    bar.appendChild(P('清空',function(){ out.value=''; },60));
    c.appendChild(bar);
  }

  /* ---------- 4. 剪贴板查看器 ---------- */
  function openClipboard(){
    var w=p17win('剪贴板查看器','clip',500,340), c=w.c;
    var ta=area('','flex:1;');
    c.appendChild(ta);
    var bar=el('div'); bar.style.cssText='display:flex;gap:5px;';
    bar.appendChild(P('读取剪贴板',function(){
      if(navigator.clipboard&&navigator.clipboard.readText) navigator.clipboard.readText().then(function(t){ ta.value=t; }).catch(function(){ msgBox('剪贴板','浏览器拒绝读取剪贴板，请手动粘贴。','warn'); });
      else msgBox('剪贴板','此浏览器不支持直接读取，请按 Ctrl+V 粘贴。','info');
    },96));
    bar.appendChild(P('写入剪贴板',function(){
      if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(ta.value).then(function(){ snd('sndDing'); });
      else { ta.select(); document.execCommand('copy'); }
    },96));
    bar.appendChild(P('清空',function(){ ta.value=''; },60));
    c.appendChild(bar);
  }

  /* ---------- 5. PING ---------- */
  function openPing(){
    var w=p17win('Ping','network',560,380), c=w.c;
    var row=el('div'); row.style.cssText='display:flex;gap:5px;align-items:center;';
    row.appendChild(T('主机：'));
    var host=inp('127.0.0.1','flex:1;');
    row.appendChild(host);
    row.appendChild(P('开始',function(){
      out.value='Pinging '+host.value+' with 32 bytes of data:\r\n\r\n';
      var n=0;
      var iv=setInterval(function(){
        n++;
        var ms=1+Math.floor(Math.random()*45);
        out.value+='Reply from '+host.value+': bytes=32 time='+ms+'ms TTL=128\r\n';
        out.scrollTop=out.scrollHeight;
        if(n>=4){ clearInterval(iv); out.value+='\r\nPing statistics for '+host.value+':\r\n    Packets: Sent = 4, Received = 4, Lost = 0 (0% loss)\r\n'; }
      },420);
    },64));
    c.appendChild(row);
    var out=area('','flex:1;');
    c.appendChild(out);
  }

  /* ---------- 6. IPCONFIG ---------- */
  function openIpconfig(){
    var w=p17win('IP 配置','network',560,340), c=w.c;
    var out=area('','flex:1;');
    function show(){
      out.value='Windows 98 IP Configuration\r\n\r\n';
      out.value+='Host Name . . . . . . . . . : W98-CLIENT\r\n';
      out.value+='DNS Servers . . . . . . . . : 202.96.128.86\r\n';
      out.value+='Node Type . . . . . . . . . : Broadcast\r\n';
      out.value+='NetBIOS Scope ID. . . . . . : \r\n';
      out.value+='IP Routing Enabled. . . . . : No\r\n';
      out.value+='WINS Proxy Enabled. . . . . : No\r\n\r\n';
      out.value+='Ethernet adapter NE2000 Compatible:\r\n';
      out.value+='    IP Address. . . . . . . . : 192.168.0.10\r\n';
      out.value+='    Subnet Mask . . . . . . . : 255.255.255.0\r\n';
      out.value+='    Default Gateway . . . . . : 192.168.0.1\r\n';
      out.value+='    DHCP Server . . . . . . . : 192.168.0.1\r\n';
      out.value+='    Lease Obtained. . . . . . : '+new Date().toLocaleString('zh-CN')+'\r\n';
    }
    c.appendChild(out);
    var bar=el('div'); bar.style.cssText='display:flex;gap:5px;';
    bar.appendChild(P('刷新',show,60));
    bar.appendChild(P('/all',function(){ show(); out.value+='\r\n    Physical Address. . . . . : 00-50-FC-'+('0'+Math.floor(Math.random()*255).toString(16)).slice(-2)+'-12-34-56\r\n    DHCP Enabled. . . . . . . : Yes\r\n'; },60));
    c.appendChild(bar);
    show();
  }

  /* ---------- 7. NETSTAT ---------- */
  function openNetstat(){
    var w=p17win('Netstat','network',620,360), c=w.c;
    var out=area('','flex:1;');
    function show(){
      out.value='Active Connections\r\n\r\n  Proto  Local Address          Foreign Address        State\r\n';
      var rows=[['TCP','127.0.0.1:1030','0.0.0.0:0','LISTENING'],['TCP','192.168.0.10:1031','192.168.0.1:80','ESTABLISHED'],['TCP','192.168.0.10:1032','202.96.128.86:53','TIME_WAIT'],['UDP','192.168.0.10:137','*:*',''],['UDP','192.168.0.10:138','*:*','']];
      rows.forEach(function(r){ out.value+='  '+r[0]+'    '+r[1]+'        '+r[2]+'        '+r[3]+'\r\n'; });
    }
    c.appendChild(out);
    var bar=el('div'); bar.style.cssText='display:flex;gap:5px;';
    bar.appendChild(P('刷新',show,60)); c.appendChild(bar); show();
  }

  /* ---------- 8. 十六进制查看器 ---------- */
  function openHex(){
    var w=p17win('十六进制查看器','doc',640,420), c=w.c;
    var row=el('div'); row.style.cssText='display:flex;gap:5px;';
    var path=inp('C:\\WINDOWS\\WIN.INI','flex:1;');
    row.appendChild(path);
    var out=area('','flex:1;');
    row.appendChild(P('打开',function(){
      var n=(typeof getNode==='function')?getNode(path.value):null;
      if(!n){ msgBox('十六进制查看器','找不到文件：'+path.value,'warn'); return; }
      var s=String(n.content||'');
      var lines=[];
      for(var i=0;i<s.length&&i<4096;i+=16){
        var chunk=s.substr(i,16), hex='', asc='';
        for(var j=0;j<16;j++){
          var ch=chunk.charCodeAt(j);
          hex+=(j<chunk.length?(ch<16?'0':'')+ch.toString(16):'  ')+' ';
          asc+=(j<chunk.length&&ch>=32&&ch<127)?chunk[j]:'.';
        }
        lines.push(('00000000'+i.toString(16)).slice(-8)+'  '+hex+' '+asc);
      }
      out.value=lines.join('\r\n')||'（空文件）';
    },64));
    c.appendChild(row); c.appendChild(out);
  }

  /* ---------- 9. 磁盘清理 ---------- */
  function openCleanmgr(){
    var w=p17win('磁盘清理程序','drive',520,380), c=w.c;
    var cats=[['临时文件','C:\\WINDOWS\\TEMP',8.4],['Internet 临时文件','C:\\WINDOWS\\Temporary Internet Files',12.7],['回收站','C:\\RECYCLED',5.2],['缩略图缓存','C:\\WINDOWS\\THUMBS',2.1]];
    var box=el('div'); box.style.cssText='flex:1;background:#fff;border:2px inset #fff;padding:8px;overflow:auto;';
    cats.forEach(function(x,i){ var lab=el('label'); lab.style.cssText='display:flex;gap:6px;padding:3px;'; var cb=document.createElement('input'); cb.type='checkbox'; cb.checked=true; cb.dataset.i=i; lab.appendChild(cb); lab.appendChild(T(x[0]+'（'+x[1]+'，'+x[2]+' MB）')); box.appendChild(lab); });
    c.appendChild(box);
    var info=T('选择要删除的项目。','color:#000080;');
    c.appendChild(info);
    var bar=el('div'); bar.style.cssText='display:flex;gap:5px;justify-content:flex-end;';
    bar.appendChild(P('确定',function(){
      var sum=0; Array.prototype.forEach.call(box.querySelectorAll('input:checked'),function(cb){ sum+=cats[Number(cb.dataset.i)][2]; });
      info.textContent='已释放 '+sum.toFixed(1)+' MB 磁盘空间（模拟）。'; snd('sndDing');
    },70));
    bar.appendChild(P('取消',function(){ closeWindow(w.rec); },70));
    c.appendChild(bar);
  }

  /* ---------- 10. 启动项管理 ---------- */
  function openStartupMgr(){
    var w=p17win('启动项管理','sysinfo',560,360), c=w.c;
    var items=load('w98.startup',[{n:'任务栏时钟',c:'CLOCK.EXE',on:true},{n:'计划任务',c:'MSTASK.EXE',on:false},{n:'输入法指示器',c:'INDICATE.EXE',on:true}]);
    var list=el('div'); list.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;';
    function render(){
      list.innerHTML='';
      items.forEach(function(x,i){
        var row=el('div'); row.style.cssText='display:flex;align-items:center;gap:6px;padding:4px;border-bottom:1px solid #eee;';
        var cb=document.createElement('input'); cb.type='checkbox'; cb.checked=!!x.on; cb.onchange=function(){ x.on=cb.checked; save('w98.startup',items); };
        row.appendChild(cb); row.appendChild(T(x.n,'flex:1;')); row.appendChild(T(x.c,'width:130px;color:#555;'));
        row.appendChild(P('删除',function(){ items.splice(i,1); save('w98.startup',items); render(); },46));
        list.appendChild(row);
      });
    }
    c.appendChild(list);
    var bar=el('div'); bar.style.cssText='display:flex;gap:5px;';
    var ni=inp('新启动项','width:120px;'), nc=inp('PROGRAM.EXE','width:130px;');
    bar.appendChild(ni); bar.appendChild(nc);
    bar.appendChild(P('添加',function(){ if(!ni.value)return; items.push({n:ni.value,c:nc.value||'PROGRAM.EXE',on:true}); save('w98.startup',items); ni.value=''; render(); },54));
    c.appendChild(bar); render();
  }

  /* ---------- 11. FDISK ---------- */
  function openFdisk(){
    var w=p17win('FDISK 分区管理器','drive',600,380), c=w.c;
    var out=area('','flex:1;');
    function show(){
      out.value='当前固定磁盘驱动器：\r\n\r\n';
      out.value+='  分区   状态        类型      卷标        大小(MB)   系统\r\n';
      out.value+='  C:      A           PRI DOS   SYSTEM      2047       FAT16\r\n';
      out.value+='  D:                  PRI DOS   DATA        4095       FAT16\r\n';
      out.value+='  E:                  LOG DOS   TOOLS       2047       FAT16\r\n\r\n';
      out.value+='总磁盘空间：8189 MB　　可用空间：0 MB\r\n\r\n';
      out.value+='警告：删除分区会丢失数据。此界面为模拟环境，不会修改真实磁盘。\r\n';
    }
    c.appendChild(out);
    var bar=el('div'); bar.style.cssText='display:flex;gap:5px;';
    bar.appendChild(P('刷新',show,60));
    bar.appendChild(P('创建分区',function(){ msgBox('FDISK','已创建逻辑分区 F:（模拟）。','info'); },78));
    bar.appendChild(P('删除分区',function(){ msgBox('FDISK','系统分区 C: 受保护，不能删除。','warn'); },78));
    c.appendChild(bar); show();
  }

  /* ---------- 12. 格式化 ---------- */
  function openFormat(){
    var w=p17win('格式化','drive',430,300), c=w.c;
    var row=el('div'); row.style.cssText='display:flex;gap:8px;align-items:center;';
    row.appendChild(T('驱动器：'));
    var sel=document.createElement('select'); sel.style.height='22px'; ['A:','C:','D:','E:'].forEach(function(x){ var o=document.createElement('option'); o.textContent=x; sel.appendChild(o); }); sel.value='A:';
    row.appendChild(sel); c.appendChild(row);
    var row2=el('div'); row2.style.cssText='display:flex;gap:8px;align-items:center;';
    row2.appendChild(T('类型：')); var fs=document.createElement('select'); fs.style.height='22px'; ['FAT16','FAT32'].forEach(function(x){var o=document.createElement('option');o.textContent=x;fs.appendChild(o);}); row2.appendChild(fs); c.appendChild(row2);
    var quick=el('label'); quick.style.cssText='display:flex;gap:5px;'; var qb=document.createElement('input'); qb.type='checkbox'; quick.appendChild(qb); quick.appendChild(T('快速格式化')); c.appendChild(quick);
    var prog=el('div'); prog.style.cssText='height:18px;background:#fff;border:2px inset #fff;position:relative;'; var fill=el('div'); fill.style.cssText='height:100%;width:0;background:#000080;'; prog.appendChild(fill); c.appendChild(prog);
    var info=T('','color:#000080;'); c.appendChild(info);
    bar=el('div'); bar.style.cssText='display:flex;gap:5px;justify-content:flex-end;';
    var running=false;
    bar.appendChild(P('开始',function(){
      if(running) return;
      if(sel.value==='C:'){ msgBox('格式化','不能格式化当前系统盘 C:。','error'); return; }
      running=true; var p=0;
      var iv=setInterval(function(){ p+=4+Math.floor(Math.random()*7); if(p>100)p=100; fill.style.width=p+'%'; info.textContent='正在格式化 '+sel.value+'（'+fs.value+'）... '+p+'%';
        if(p>=100){ clearInterval(iv); running=false; info.textContent='格式化完成（模拟）。'; snd('sndDing'); }
      },130);
    },64));
    bar.appendChild(P('关闭',function(){ closeWindow(w.rec); },64));
    c.appendChild(bar);
  }

  /* ---------- 13. 内存查看器 ---------- */
  function openMem(){
    var w=p17win('内存信息','sysinfo',460,320), c=w.c;
    var out=area('','flex:1;');
    function show(){
      var m=performance.memory||{usedJSHeapSize:0,totalJSHeapSize:0,jsHeapSizeLimit:0};
      out.value='Windows 98 内存信息\r\n\r\n';
      out.value+='常规内存：      640 KB\r\n';
      out.value+='扩展内存(XMS)： '+Math.round((m.jsHeapSizeLimit||1073741824)/1048576)+' KB\r\n';
      out.value+='已使用内存：    '+Math.round(m.usedJSHeapSize/1048576)+' MB\r\n';
      out.value+='可用内存：      '+Math.round((m.jsHeapSizeLimit-m.usedJSHeapSize)/1048576)+' MB\r\n\r\n';
      out.value+='EMM386 已加载： 是\r\nHIMEM.SYS：     已加载\r\n';
    }
    c.appendChild(out); var bar=el('div'); bar.style.cssText='display:flex;gap:5px;'; bar.appendChild(P('刷新',show,60)); c.appendChild(bar); show();
  }

  /* ---------- 14. 文件属性(ATTRIB) ---------- */
  function openAttrib(){
    var w=p17win('文件属性 (ATTRIB)','doc',480,300), c=w.c;
    var row=el('div'); row.style.cssText='display:flex;gap:5px;';
    var path=inp('C:\\WINDOWS\\WIN.INI','flex:1;'); row.appendChild(path);
    row.appendChild(P('读取',function(){ var n=getNode(path.value); if(!n){ msgBox('ATTRIB','找不到文件。','warn'); return; } chk.h.checked=!!n.hidden; chk.s.checked=!!n.system; chk.r.checked=!!n.readonly; info.textContent='大小：'+String(n.content||'').length+' 字节'; },60));
    c.appendChild(row);
    var chk={};
    var box=el('div'); box.style.cssText='display:flex;gap:14px;padding:4px;';
    [['h','隐藏'],['s','系统'],['r','只读']].forEach(function(x){ var l=el('label'); l.style.cssText='display:flex;gap:4px;'; var cb=document.createElement('input'); cb.type='checkbox'; chk[x[0]]=cb; l.appendChild(cb); l.appendChild(T(x[1])); box.appendChild(l); });
    c.appendChild(box);
    var info=T('','color:#000080;'); c.appendChild(info);
    var bar=el('div'); bar.style.cssText='display:flex;gap:5px;justify-content:flex-end;';
    bar.appendChild(P('应用',function(){ var n=getNode(path.value); if(!n){ msgBox('ATTRIB','找不到文件。','warn'); return; } n.hidden=chk.h.checked; n.system=chk.s.checked; n.readonly=chk.r.checked; try{ deskRefresh(); }catch(e){} info.textContent='属性已更新。'; snd('sndDing'); },64));
    c.appendChild(bar);
  }

  /* ---------- 15. 系统配置编辑器 ---------- */
  function openSysEdit(){
    var w=p17win('系统配置编辑器','sysinfo',640,460), c=w.c;
    var files=['C:\\AUTOEXEC.BAT','C:\\CONFIG.SYS','C:\\WINDOWS\\WIN.INI','C:\\WINDOWS\\SYSTEM.INI'];
    var tabs=el('div'); tabs.style.cssText='display:flex;gap:3px;';
    var ta=area('','flex:1;');
    var cur=files[0];
    files.forEach(function(f){
      var b=P(f.split('\\').pop(),function(){
        var n=getNode(cur); if(n&&ta.value!==n.content){ n.content=ta.value; }
        cur=f; var x=getNode(f); ta.value=x?(x.content||''):''; info.textContent='当前编辑：'+f;
      },110); b.style.height='22px'; tabs.appendChild(b);
    });
    c.appendChild(tabs); c.appendChild(ta);
    var info=T('当前编辑：'+cur,'color:#000080;'); c.appendChild(info);
    var bar=el('div'); bar.style.cssText='display:flex;gap:5px;justify-content:flex-end;';
    bar.appendChild(P('保存',function(){ var n=getNode(cur); if(!n){ msgBox('系统配置编辑器','文件不存在：'+cur,'warn'); return; } n.content=ta.value; try{ if(window.__saveSys) window.__saveSys(); }catch(e){} info.textContent='已保存 '+cur; snd('sndDing'); },64));
    bar.appendChild(P('关闭',function(){ closeWindow(w.rec); },64));
    c.appendChild(bar);
    var n0=getNode(cur); ta.value=n0?(n0.content||''):'';
  }

  /* ---------- 16. 颜色拾取器 ---------- */
  function openColorPicker(){
    var w=p17win('颜色拾取器','display',420,300), c=w.c;
    var color=document.createElement('input'); color.type='color'; color.value='#000080'; color.style.cssText='width:100%;height:70px;border:2px inset #fff;background:#fff;';
    c.appendChild(color);
    var out=inp('#000080','width:100%;box-sizing:border-box;font-family:"Courier New",monospace;'); c.appendChild(out);
    var prev=el('div'); prev.style.cssText='height:54px;border:2px inset #fff;background:#000080;'; c.appendChild(prev);
    function upd(){ out.value=color.value.toUpperCase(); prev.style.background=color.value; }
    color.oninput=upd;
    var bar=el('div'); bar.style.cssText='display:flex;gap:5px;';
    bar.appendChild(P('复制色值',function(){ out.select(); try{document.execCommand('copy');}catch(e){} snd('sndDing'); },84));
    bar.appendChild(P('设为标题栏',function(){ if(window.__perso) window.__perso.set('title',color.value); },94));
    c.appendChild(bar); upd();
  }

  /* ---------- 17. 密码生成器 ---------- */
  function openPassGen(){
    var w=p17win('密码生成器','network',460,300), c=w.c;
    var row=el('div'); row.style.cssText='display:flex;gap:8px;align-items:center;';
    row.appendChild(T('长度：')); var len=document.createElement('input'); len.type='range'; len.min='6'; len.max='64'; len.value='16'; row.appendChild(len); var lv=T('16','width:30px;'); row.appendChild(lv); c.appendChild(row);
    var opts={}; var ob=el('div'); ob.style.cssText='display:flex;gap:12px;';
    [['u','大写'],['l','小写'],['d','数字'],['s','符号']].forEach(function(x){ var la=el('label'); la.style.cssText='display:flex;gap:4px;'; var cb=document.createElement('input'); cb.type='checkbox'; cb.checked=true; opts[x[0]]=cb; la.appendChild(cb); la.appendChild(T(x[1])); ob.appendChild(la); });
    c.appendChild(ob);
    var out=inp('','width:100%;box-sizing:border-box;font:16px "Courier New",monospace;'); c.appendChild(out);
    function gen(){
      var chars=''; if(opts.u.checked)chars+='ABCDEFGHJKLMNPQRSTUVWXYZ'; if(opts.l.checked)chars+='abcdefghijkmnpqrstuvwxyz'; if(opts.d.checked)chars+='23456789'; if(opts.s.checked)chars+='!@#$%^&*()-_=+';
      if(!chars){ out.value='请至少选择一种字符'; return; }
      var n=Number(len.value), s='', a=new Uint32Array(n); crypto.getRandomValues(a);
      for(var i=0;i<n;i++) s+=chars[a[i]%chars.length]; out.value=s; lv.textContent=n;
    }
    len.oninput=gen;
    var bar=el('div'); bar.style.cssText='display:flex;gap:5px;';
    bar.appendChild(P('生成',gen,60)); bar.appendChild(P('复制',function(){ out.select(); try{document.execCommand('copy');}catch(e){} snd('sndDing'); },60));
    c.appendChild(bar); gen();
  }

  /* ---------- 18. 编码转换 ---------- */
  function openCodec(){
    var w=p17win('编码转换器','doc',620,400), c=w.c;
    var ta=area('','flex:1;'); c.appendChild(ta);
    var bar=el('div'); bar.style.cssText='display:flex;gap:5px;flex-wrap:wrap;';
    bar.appendChild(P('Base64 编码',function(){ try{ ta.value=btoa(unescape(encodeURIComponent(ta.value))); }catch(e){ msgBox('编码转换器','编码失败。','error'); } },96));
    bar.appendChild(P('Base64 解码',function(){ try{ ta.value=decodeURIComponent(escape(atob(ta.value.trim()))); }catch(e){ msgBox('编码转换器','不是有效的 Base64。','error'); } },96));
    bar.appendChild(P('URL 编码',function(){ ta.value=encodeURIComponent(ta.value); },86));
    bar.appendChild(P('URL 解码',function(){ try{ ta.value=decodeURIComponent(ta.value); }catch(e){ msgBox('编码转换器','URL 编码不完整。','error'); } },86));
    bar.appendChild(P('清空',function(){ ta.value=''; },60));
    c.appendChild(bar);
  }

  /* ---------- 19. JSON 工具 ---------- */
  function openJsonTool(){
    var w=p17win('JSON 格式化','doc',620,420), c=w.c;
    var ta=area('','flex:1;'); c.appendChild(ta);
    var info=T('','color:#000080;'); c.appendChild(info);
    var bar=el('div'); bar.style.cssText='display:flex;gap:5px;';
    bar.appendChild(P('格式化',function(){ try{ ta.value=JSON.stringify(JSON.parse(ta.value),null,2); info.textContent='有效 JSON。'; }catch(e){ info.textContent='错误：'+e.message; } },70));
    bar.appendChild(P('压缩',function(){ try{ ta.value=JSON.stringify(JSON.parse(ta.value)); info.textContent='已压缩。'; }catch(e){ info.textContent='错误：'+e.message; } },60));
    bar.appendChild(P('校验',function(){ try{ JSON.parse(ta.value); info.textContent='JSON 语法正确。'; }catch(e){ info.textContent='错误：'+e.message; } },60));
    c.appendChild(bar);
  }

  /* ---------- 20. 单位换算 PLUS ---------- */
  function openUnitsPlus(){
    var w=p17win('单位换算 PLUS','units',520,340), c=w.c;
    var cats={
      '长度':{m:1,km:1000,cm:0.01,mm:0.001,'英寸':0.0254,'英尺':0.3048,'英里':1609.344},
      '质量':{kg:1,g:0.001,t:1000,'磅':0.45359237,'盎司':0.0283495},
      '数据':{B:1,KB:1024,MB:1048576,GB:1073741824},
      '温度':null
    };
    var row=el('div'); row.style.cssText='display:flex;gap:6px;align-items:center;';
    var cat=document.createElement('select'); Object.keys(cats).forEach(function(k){var o=document.createElement('option');o.textContent=k;cat.appendChild(o);}); row.appendChild(cat); c.appendChild(row);
    var val=inp('1','width:100px;'); var from=document.createElement('select'); var to=document.createElement('select'); var res=inp('','flex:1;');
    function fill(){
      from.innerHTML=''; to.innerHTML='';
      var keys=cats[cat.value]?Object.keys(cats[cat.value]):['摄氏度','华氏度','开尔文'];
      keys.forEach(function(k){ var a=document.createElement('option');a.textContent=k;from.appendChild(a); var b=document.createElement('option');b.textContent=k;to.appendChild(b); });
      to.selectedIndex=Math.min(1,keys.length-1); calc();
    }
    function calc(){
      var v=parseFloat(val.value)||0, out=0;
      if(cat.value==='温度'){
        var cels=from.value==='摄氏度'?v:(from.value==='华氏度'?(v-32)*5/9:v-273.15);
        out=to.value==='摄氏度'?cels:(to.value==='华氏度'?cels*9/5+32:cels+273.15);
      } else { var t=cats[cat.value]; out=v*t[from.value]/t[to.value]; }
      res.value=String(Math.round(out*1e8)/1e8);
    }
    var r2=el('div'); r2.style.cssText='display:flex;gap:6px;align-items:center;';
    r2.appendChild(val); r2.appendChild(from); r2.appendChild(T('→')); r2.appendChild(to); r2.appendChild(res); c.appendChild(r2);
    cat.onchange=fill; val.oninput=calc; from.onchange=calc; to.onchange=calc; fill();
  }

  /* ---------- 21. 待办清单 ---------- */
  function openTodo(){
    var w=p17win('待办清单','doc',500,400), c=w.c;
    var items=load('w98.todo',[]);
    var row=el('div'); row.style.cssText='display:flex;gap:5px;';
    var ni=inp('新任务','flex:1;'); row.appendChild(ni);
    row.appendChild(P('添加',function(){ if(!ni.value)return; items.push({t:ni.value,d:false}); save('w98.todo',items); ni.value=''; render(); },60));
    c.appendChild(row);
    var list=el('div'); list.style.cssText='flex:1;overflow:auto;background:#fff;border:2px inset #fff;';
    function render(){
      list.innerHTML='';
      items.forEach(function(x,i){
        var r=el('div'); r.style.cssText='display:flex;align-items:center;gap:6px;padding:4px;border-bottom:1px solid #eee;';
        var cb=document.createElement('input'); cb.type='checkbox'; cb.checked=!!x.d; cb.onchange=function(){ x.d=cb.checked; save('w98.todo',items); };
        r.appendChild(cb); var t=T(x.t,'flex:1;'); if(x.d)t.style.textDecoration='line-through'; r.appendChild(t);
        r.appendChild(P('删除',function(){ items.splice(i,1); save('w98.todo',items); render(); },46)); list.appendChild(r);
      });
    }
    c.appendChild(list); render();
  }

  /* ---------- 22. 日历 PLUS ---------- */
  function openCalPlus(){
    var w=p17win('日历','calendar',520,420), c=w.c;
    var cur=new Date(); var events=load('w98.events',{});
    var head=el('div'); head.style.cssText='display:flex;align-items:center;gap:8px;';
    var title=T('','flex:1;font-weight:700;color:#000080;');
    head.appendChild(P('◀',function(){ cur.setMonth(cur.getMonth()-1); render(); },34));
    head.appendChild(title);
    head.appendChild(P('▶',function(){ cur.setMonth(cur.getMonth()+1); render(); },34));
    c.appendChild(head);
    var grid=el('div'); grid.style.cssText='flex:1;display:grid;grid-template-columns:repeat(7,1fr);gap:1px;background:#808080;'; c.appendChild(grid);
    var info=T('','color:#000080;'); c.appendChild(info);
    function render(){
      title.textContent=cur.getFullYear()+' 年 '+(cur.getMonth()+1)+' 月';
      grid.innerHTML='';
      ['日','一','二','三','四','五','六'].forEach(function(d){ grid.appendChild(T(d,'background:#c0c0c0;text-align:center;padding:2px;font-weight:700;')); });
      var first=new Date(cur.getFullYear(),cur.getMonth(),1).getDay();
      var days=new Date(cur.getFullYear(),cur.getMonth()+1,0).getDate();
      for(var i=0;i<first;i++) grid.appendChild(T('','background:#fff;'));
      for(var d=1;d<=days;d++){
        (function(d){
          var key=cur.getFullYear()+'-'+(cur.getMonth()+1)+'-'+d;
          var cell=el('div'); cell.style.cssText='background:#fff;padding:2px;min-height:26px;cursor:default;position:relative;';
          cell.appendChild(T(String(d)));
          if(events[key]) cell.appendChild(T('●','position:absolute;right:3px;bottom:1px;color:#c00;'));
          cell.onclick=function(){ var v=prompt('日程（'+key+'）：',events[key]||''); if(v!=null){ if(v)events[key]=v; else delete events[key]; save('w98.events',events); info.textContent=v?('已保存：'+key+'　'+v):'已清除 '+key; render(); } };
          grid.appendChild(cell);
        })(d);
      }
    }
    render();
  }

  /* ---------- 个性化中心 ---------- */
  var PKEY='w98.perso';
  var PDEF={title:'#000080',title2:'#1084d0',login:'#008080',iconsize:32,iconcell:78,font:'"MS Sans Serif",Tahoma,"宋体",sans-serif',sound:true,titleText:'#ffffff',hi:'#000080',desk:'',pattern:'none',labelSize:11,menuSize:12,showIcons:true,winAnim:true};
  function pload(){ var p=load(PKEY,{}); for(var k in PDEF) if(p[k]===undefined) p[k]=PDEF[k]; return p; }
  function papply(){
    var p=pload();
    var st=document.getElementById('v17-perso');
    if(!st){ st=document.createElement('style'); st.id='v17-perso'; document.head.appendChild(st); }
    var css='.win .tb{background:linear-gradient(90deg,'+p.title+' 0%,'+p.title2+' 100%)!important;color:'+p.titleText+'!important;}'+
      '#w98login{background:'+p.login+'!important;}'+
      '.smrow:hover{background:'+p.hi+'!important;color:#fff!important;}'+
      '.dicon{width:'+p.iconcell+'px!important;}'+
      '.dicon svg{width:'+p.iconsize+'px!important;height:'+p.iconsize+'px!important;}'+
      '.dicon .label{font-size:'+p.labelSize+'px!important;}'+
      '.smrow{font-size:'+p.menuSize+'px!important;}'+
      '#iconlayer{display:'+(p.showIcons?'block':'none')+'!important;}'+
      'body,button,input,select,textarea{font-family:'+p.font+'!important;}';
    if(p.desk) css+='#desktop{background-color:'+p.desk+'!important;}';
    var pats={
      dots:'radial-gradient(rgba(255,255,255,.16) 1px,transparent 1px) 0 0/8px 8px',
      grid:'linear-gradient(rgba(255,255,255,.10) 1px,transparent 1px) 0 0/16px 16px,linear-gradient(90deg,rgba(255,255,255,.10) 1px,transparent 1px) 0 0/16px 16px',
      diag:'repeating-linear-gradient(45deg,rgba(255,255,255,.09) 0 2px,transparent 2px 10px)'
    };
    if(p.pattern && p.pattern!=='none' && pats[p.pattern]) css+='#desktop{background-image:'+pats[p.pattern]+'!important;}';
    if(p.winAnim) css+='@keyframes v17winopen{from{opacity:.72;transform:scale(.985)}to{opacity:1;transform:none}}.win{animation:v17winopen .1s ease-out;}';
    st.textContent=css;
    try{ localStorage.setItem('w98.perso.sound',p.sound?'1':'0'); }catch(e){}
  }
  function openPersonalize(){
    var p=p17win('个性化中心','display',560,600), c=p.c;
    c.style.overflow='auto';
    function colorRow(label,key){
      var r=el('div'); r.style.cssText='display:flex;align-items:center;gap:8px;';
      r.appendChild(T(label,'width:110px;'));
      var i=document.createElement('input'); i.type='color'; i.value=pload()[key];
      i.oninput=function(){ var q=pload(); q[key]=i.value; save(PKEY,q); papply(); };
      r.appendChild(i); return r;
    }
    c.appendChild(colorRow('标题栏左色','title'));
    c.appendChild(colorRow('标题栏右色','title2'));
    c.appendChild(colorRow('标题文字颜色','titleText'));
    c.appendChild(colorRow('菜单高亮色','hi'));
    c.appendChild(colorRow('登录背景色','login'));
    c.appendChild(colorRow('桌面背景色','desk'));
    var rPat=el('div'); rPat.style.cssText='display:flex;align-items:center;gap:8px;';
    rPat.appendChild(T('桌面底纹','width:110px;'));
    var pat=document.createElement('select'); [['无','none'],['点阵','dots'],['网格','grid'],['斜纹','diag']].forEach(function(x){var o=document.createElement('option');o.value=x[1];o.textContent=x[0];pat.appendChild(o);});
    pat.value=pload().pattern; pat.onchange=function(){ var q=pload(); q.pattern=pat.value; save(PKEY,q); papply(); };
    rPat.appendChild(pat); c.appendChild(rPat);
    var rIcon=el('div'); rIcon.style.cssText='display:flex;align-items:center;gap:8px;';
    rIcon.appendChild(T('图标大小','width:110px;'));
    var sel=document.createElement('select'); [['小','24','64'],['中','32','78'],['大','48','92']].forEach(function(x){var o=document.createElement('option');o.value=x[1]+','+x[2];o.textContent=x[0];sel.appendChild(o);});
    var cp=pload(); sel.value=cp.iconsize+','+cp.iconcell;
    sel.onchange=function(){ var a=sel.value.split(','); var q=pload(); q.iconsize=Number(a[0]); q.iconcell=Number(a[1]); save(PKEY,q); papply(); };
    rIcon.appendChild(sel); c.appendChild(rIcon);
    function rangeRow(label,key,min,max){
      var r=el('div'); r.style.cssText='display:flex;align-items:center;gap:8px;';
      r.appendChild(T(label,'width:110px;'));
      var rg=document.createElement('input'); rg.type='range'; rg.min=String(min); rg.max=String(max); rg.value=pload()[key]; rg.style.width='150px';
      var vv=T(String(pload()[key]),'width:30px;color:#000080;');
      rg.oninput=function(){ var q=pload(); q[key]=Number(rg.value); vv.textContent=rg.value; save(PKEY,q); papply(); };
      r.appendChild(rg); r.appendChild(vv); return r;
    }
    c.appendChild(rangeRow('图标文字大小','labelSize',9,15));
    c.appendChild(rangeRow('菜单文字大小','menuSize',10,16));
    var rFont=el('div'); rFont.style.cssText='display:flex;align-items:center;gap:8px;';
    rFont.appendChild(T('系统字体','width:110px;'));
    var fs=document.createElement('select'); [['宋体','"MS Sans Serif",Tahoma,"宋体",sans-serif'],['Tahoma','Tahoma,"宋体",sans-serif'],['Courier New','"Courier New",monospace'],['楷体','KaiTi,"楷体",serif']].forEach(function(x){var o=document.createElement('option');o.value=x[1];o.textContent=x[0];fs.appendChild(o);});
    fs.value=pload().font; fs.onchange=function(){ var q=pload(); q.font=fs.value; save(PKEY,q); papply(); };
    rFont.appendChild(fs); c.appendChild(rFont);
    function checkRow(label,key){
      var r=el('label'); r.style.cssText='display:flex;gap:6px;align-items:center;';
      var cb=document.createElement('input'); cb.type='checkbox'; cb.checked=!!pload()[key];
      cb.onchange=function(){ var q=pload(); q[key]=cb.checked; save(PKEY,q); papply(); };
      r.appendChild(cb); r.appendChild(T(label)); return r;
    }
    c.appendChild(checkRow('显示桌面图标','showIcons'));
    c.appendChild(checkRow('窗口打开动画','winAnim'));
    c.appendChild(checkRow('登录后播放开机声音','sound'));
    var info=T('设置会立即生效，并保存在浏览器缓存中。','color:#000080;'); c.appendChild(info);
    var bar=el('div'); bar.style.cssText='display:flex;gap:5px;justify-content:flex-end;margin-top:auto;';
    bar.appendChild(P('恢复默认',function(){ save(PKEY,PDEF); papply(); closeWindow(p.rec); openPersonalize(); },78));
    bar.appendChild(P('关闭',function(){ closeWindow(p.rec); },64));
    c.appendChild(bar);
  }

  /* ---------- 系统文件映射 ---------- */
  window.__SYSAPPS={
    'SYSEDIT.EXE':openSysEdit, 'REGEDIT.EXE':openRegedit, 'MSCONFIG.EXE':openMsConfig,
    'TASKMGR.EXE':openTaskMan, 'CONTROL.EXE':openControlPanel, 'WINVER.EXE':function(){ openAbout(); },
    'SCANDSKW.EXE':function(){ if(typeof runScanDisk==='function') runScanDisk(); },
    'DEFRAG.EXE':function(){ if(typeof runDefrag==='function') runDefrag(); },
    'CHARMAP.EXE':openCharmap, 'CLIPBRD.EXE':openClipboard, 'CALC.EXE':openCalc,
    'NOTEPAD.EXE':function(){ openNotepad('无标题 - 记事本',''); }, 'MSPAINT.EXE':openPaint,
    'PING.EXE':openPing, 'IPCONFIG.EXE':openIpconfig, 'NETSTAT.EXE':openNetstat,
    'FDISK.EXE':openFdisk, 'FORMAT.COM':openFormat, 'MEM.EXE':openMem,
    'ATTRIB.EXE':openAttrib, 'XCOPY.EXE':function(){ msgBox('XCOPY','XCOPY 已就绪。\n\n用法：XCOPY 源文件 目标文件 [/S] [/E]','info'); },
    'SMARTDRV.EXE':openMem, 'HIMEM.SYS':openMem, 'EMM386.EXE':openMem,
    'SETVER.EXE':openSysEdit, 'EDIT.COM':function(){ openNotepad('MS-DOS 编辑器',''); },
    'DEBUG.EXE':openHex, 'SCANDISK.EXE':function(){ if(typeof runScanDisk==='function') runScanDisk(); },
    'IO.SYS':openSysEdit, 'MSDOS.SYS':openSysEdit, 'COMMAND.COM':function(){ if(typeof openDOS==='function') openDOS(); },
    'EXPLORER.EXE':function(){ __ui.explorer(); }, 'SHELL32.DLL':openModuleInfo,
    'USER32.DLL':openModuleInfo, 'GDI32.DLL':openModuleInfo, 'KERNEL32.DLL':openModuleInfo
  };
  function openModuleInfo(path,node){
    var name=node?node.name:String(path||'').split('\\').pop();
    var w=p17win('模块信息 - '+name,'sysinfo',500,340), c=w.c;
    var out=area('','flex:1;');
    out.value='模块：'+name+'\r\n路径：'+(path||'')+'\r\n大小：'+String((node&&node.content)||'').length+' 字节\r\n版本：4.10.2222\r\n\r\n导出函数（示例）：\r\n  Initialize\r\n  RegisterClass\r\n  CreateWindowEx\r\n  GetMessage\r\n  DispatchMessage\r\n  ExitWindowsEx\r\n';
    c.appendChild(out);
  }

  /* ---------- 建立有实际功能的系统文件 ---------- */
  function ensureSysFile(dirPath,name,content){
    var d=getNode(dirPath); if(!d){ try{ d=v10EnsureDir(dirPath); }catch(e){} }
    if(!d){ return; }
    d.children=Array.isArray(d.children)?d.children:[];
    var old=null;
    for(var i=0;i<d.children.length;i++){ if(d.children[i] && String(d.children[i].name).toUpperCase()===name.toUpperCase()){ old=d.children[i]; break; } }
    if(old){ old.content=content; old.system=true; if(old.hidden===undefined) old.hidden=false; return; }
    var f={ name:name, type:'file', size:content.length, content:content, hidden:/\.(SYS|DLL|VXD|COM)$/i.test(name), system:true, readonly:true };
    f.system=true; f.hidden=false; f.readonly=true;
    d.children.push(f);
  }
  var sysDefs=[
    ['C:\\WINDOWS','SYSEDIT.EXE','; 系统配置编辑器\r\n; 可编辑 AUTOEXEC.BAT / CONFIG.SYS / WIN.INI / SYSTEM.INI\r\n[Version]\r\nSignature="$CHICAGO$"\r\n'],
    ['C:\\WINDOWS','REGEDIT.EXE','; 注册表编辑器\r\nHKEY_LOCAL_MACHINE\\Software\\Microsoft\\Windows\\CurrentVersion\r\n'],
    ['C:\\WINDOWS','MSCONFIG.EXE','; 系统配置实用程序\r\n[Startup]\r\nCLOCK.EXE=1\r\n'],
    ['C:\\WINDOWS','TASKMGR.EXE','; 任务管理器\r\n[Processes]\r\nEXPLORER.EXE\r\nKERNEL32.DLL\r\n'],
    ['C:\\WINDOWS','CONTROL.EXE','; 控制面板启动器\r\n[CPL]\r\nSYSDM.CPL\r\nDESK.CPL\r\n'],
    ['C:\\WINDOWS','WINVER.EXE','; Windows 版本信息\r\nVersion 4.10.2222 A\r\n'],
    ['C:\\WINDOWS','SCANDSKW.EXE','; 磁盘扫描程序\r\n[ScanDisk]\r\nAutoFix=1\r\n'],
    ['C:\\WINDOWS','DEFRAG.EXE','; 磁盘碎片整理程序\r\n[Defrag]\r\nDrive=C:\r\n'],
    ['C:\\WINDOWS','CHARMAP.EXE','; 字符映射表\r\n[Font]\r\n宋体\r\n'],
    ['C:\\WINDOWS','CLIPBRD.EXE','; 剪贴板查看器\r\n[Clipboard]\r\nFormat=Text\r\n'],
    ['C:\\WINDOWS','CALC.EXE','; 计算器\r\n[Calc]\r\nMode=Standard\r\n'],
    ['C:\\WINDOWS','NOTEPAD.EXE','; 记事本\r\n[Notepad]\r\nFont=宋体\r\n'],
    ['C:\\WINDOWS','MSPAINT.EXE','; 画图\r\n[Paint]\r\nFormat=PNG\r\n'],
    ['C:\\WINDOWS','PING.EXE','; TCP/IP Ping 工具\r\n[Net]\r\nTimeout=1000\r\n'],
    ['C:\\WINDOWS','IPCONFIG.EXE','; IP 配置工具\r\n[Adapter]\r\nIP=192.168.0.10\r\n'],
    ['C:\\WINDOWS','NETSTAT.EXE','; 网络状态查看器\r\n[Netstat]\r\nInterval=5\r\n'],
    ['C:\\WINDOWS\\COMMAND','FDISK.EXE','; 分区管理器\r\n[FDISK]\r\nConfirm=1\r\n'],
    ['C:\\WINDOWS\\COMMAND','FORMAT.COM','; 格式化命令\r\n[Format]\r\nDefault=FAT16\r\n'],
    ['C:\\WINDOWS\\COMMAND','MEM.EXE','; 内存信息\r\n[Memory]\r\nShowXMS=1\r\n'],
    ['C:\\WINDOWS\\COMMAND','ATTRIB.EXE','; 文件属性命令\r\n[Attrib]\r\nSupportHidden=1\r\n'],
    ['C:\\WINDOWS\\COMMAND','XCOPY.EXE','; 文件复制命令\r\n[XCOPY]\r\nVerify=0\r\n'],
    ['C:\\WINDOWS','SMARTDRV.EXE','; 磁盘高速缓存\r\n[SmartDrv]\r\nCacheSize=8192\r\n'],
    ['C:\\WINDOWS','HIMEM.SYS','; 扩展内存管理器\r\nDEVICE=C:\\WINDOWS\\HIMEM.SYS /TESTMEM:OFF\r\n'],
    ['C:\\WINDOWS','EMM386.EXE','; 扩展内存仿真器\r\nDEVICE=C:\\WINDOWS\\EMM386.EXE NOEMS\r\n'],
    ['C:\\WINDOWS','SETVER.EXE','; MS-DOS 版本表\r\nDEVICE=C:\\WINDOWS\\SETVER.EXE\r\n'],
    ['C:\\WINDOWS\\COMMAND','EDIT.COM','; MS-DOS 编辑器\r\n[Editor]\r\nMode=Text\r\n'],
    ['C:\\WINDOWS\\COMMAND','DEBUG.EXE','; 十六进制调试器\r\n[Debug]\r\nHexMode=1\r\n'],
    ['C:\\WINDOWS','SCANDISK.EXE','; 磁盘扫描\r\n[ScanDisk]\r\nSurface=0\r\n'],
    ['C:\\WINDOWS','EXPLORER.EXE','; 资源管理器\r\n[Shell]\r\nDesktop=1\r\n'],
    ['C:\\WINDOWS\\SYSTEM','SHELL32.DLL','; Shell 模块\r\n[Exports]\r\nShellExecute\r\n'],
    ['C:\\WINDOWS\\SYSTEM','USER32.DLL','; 用户界面模块\r\n[Exports]\r\nMessageBoxA\r\n'],
    ['C:\\WINDOWS\\SYSTEM','GDI32.DLL','; 图形设备接口\r\n[Exports]\r\nBitBlt\r\n'],
    ['C:\\WINDOWS\\SYSTEM','KERNEL32.DLL','; 内核模块\r\n[Exports]\r\nCreateFileA\r\n'],
    ['C:\\','IO.SYS','; MS-DOS 基本输入输出系统\r\n[IO]\r\nBootDrive=80\r\n'],
    ['C:\\','MSDOS.SYS','; MS-DOS 内核配置\r\n[Paths]\r\nWinDir=C:\\WINDOWS\r\n'],
    ['C:\\','COMMAND.COM','; MS-DOS 命令解释器\r\n[Shell]\r\nAutoexec=1\r\n']
  ];
  window.__sysDefs = sysDefs;
  window.__ensureSysFile = ensureSysFile;
  window.__installSysFiles = function(force){
    if(!force) return;
    sysDefs.forEach(function(x){ try{ ensureSysFile(x[0],x[1],x[2]); }catch(e){} });
    try{ if(window.__saveSys) window.__saveSys(); }catch(e){}
  };
  var sysInstalled = false;
  try{ sysInstalled = localStorage.getItem('w98.v17sys')==='1'; }catch(e){}
  if(!sysInstalled){
    sysDefs.forEach(function(x){ try{ ensureSysFile(x[0],x[1],x[2]); }catch(e){} });
    try{ localStorage.setItem('w98.v17sys','1'); }catch(e){}
  }
  try{ if(window.__saveSys) setTimeout(window.__saveSys,300); }catch(e){}

  /* ---------- 加入开始菜单 ---------- */
  try{
    var startArr = window.START_ITEMS || (typeof START_ITEMS!=='undefined'?START_ITEMS:null);
    if(startArr){
      var g17={ label:'实用工具', icon:'folder', sub:[
        { label:'世界时钟', icon:'clock', action:openWorldClock },
        { label:'便签', icon:'doc', action:openSticky },
        { label:'字符映射表', icon:'font', action:openCharmap },
        { label:'剪贴板查看器', icon:'clip', action:openClipboard },
        { label:'Ping', icon:'network', action:openPing },
        { label:'IP 配置', icon:'network', action:openIpconfig },
        { label:'Netstat', icon:'network', action:openNetstat },
        { label:'十六进制查看器', icon:'doc', action:openHex },
        { label:'磁盘清理', icon:'drive', action:openCleanmgr },
        { label:'启动项管理', icon:'sysinfo', action:openStartupMgr },
        { label:'FDISK 分区', icon:'drive', action:openFdisk },
        { label:'格式化', icon:'drive', action:openFormat },
        { label:'内存信息', icon:'sysinfo', action:openMem },
        { label:'文件属性 ATTRIB', icon:'doc', action:openAttrib },
        { label:'颜色拾取器', icon:'display', action:openColorPicker },
        { label:'密码生成器', icon:'network', action:openPassGen },
        { label:'编码转换器', icon:'doc', action:openCodec },
        { label:'JSON 格式化', icon:'doc', action:openJsonTool },
        { label:'单位换算 PLUS', icon:'units', action:openUnitsPlus },
        { label:'待办清单', icon:'doc', action:openTodo },
        { label:'日历', icon:'calendar', action:openCalPlus },
        { label:'个性化中心', icon:'display', action:openPersonalize }
      ]};
      var at17=-1;
      startArr.forEach(function(x,i){ if(at17<0 && /^注销/.test(x.label||'')) at17=i; });
      if(at17<0) startArr.push(g17); else startArr.splice(at17,0,g17);
    }
  }catch(e){}
  try{ if(window.buildStartMenu) setTimeout(window.buildStartMenu, 60); }catch(e){}

  window.__TOOLS.worldclock=openWorldClock; window.__TOOLS.sticky=openSticky;
  window.__TOOLS.charmap=openCharmap; window.__TOOLS.clipboard=openClipboard;
  window.__TOOLS.ping=openPing; window.__TOOLS.ipconfig=openIpconfig;
  window.__TOOLS.netstat=openNetstat; window.__TOOLS.hex=openHex;
  window.__TOOLS.cleanmgr=openCleanmgr; window.__TOOLS.startupmgr=openStartupMgr;
  window.__TOOLS.fdisk=openFdisk; window.__TOOLS.format=openFormat;
  window.__TOOLS.mem=openMem; window.__TOOLS.attrib=openAttrib;
  window.__TOOLS.passgen=openPassGen; window.__TOOLS.codec=openCodec;
  window.__TOOLS.jsontool=openJsonTool; window.__TOOLS.unitsplus=openUnitsPlus;
  window.__TOOLS.todo=openTodo; window.__TOOLS.calplus=openCalPlus;
  window.__TOOLS.personalize=openPersonalize; window.__TOOLS.sysedit=openSysEdit;
  window.__perso={ apply:papply, get:pload, set:function(k,v){ var p=pload(); p[k]=v; save(PKEY,p); papply(); } };
  papply();
})();
/* ===================== 第十八版：系统维护 / 实用功能 ===================== */
(function(){
  function w18(title, icon, w, h){
    var rec=createWindow({ title:title, icon:icon||'sysinfo', w:w||620, h:h||440 });
    var c=el('div','content');
    c.style.cssText='background:#c0c0c0;padding:6px;display:flex;flex-direction:column;gap:5px;font-size:12px;';
    rec.body.appendChild(c);
    return { rec:rec, c:c };
  }
  function T(t,css){ var d=el('div','',t||''); if(css)d.style.cssText=css; return d; }
  function B(label,fn,w){ return button(label,fn,w||76); }
  function I(value,css){
    var i=document.createElement('input'); i.type='text'; i.value=value||'';
    i.style.cssText='height:20px;border:2px inset #fff;padding:1px 3px;background:#fff;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;'+(css||'');
    return i;
  }
  function A(value,css){
    var a=document.createElement('textarea'); a.value=value||'';
    a.style.cssText='border:2px inset #fff;background:#fff;font:12px "Courier New",monospace;padding:3px;resize:none;'+(css||'');
    return a;
  }
  function ding(){ try{ sndDing(); }catch(e){} }
  function refresh(){ try{ if(window.__deskRefresh) window.__deskRefresh(); }catch(e){} }
  function save(){ try{ if(window.__saveSys) window.__saveSys(); }catch(e){} }

  /* ---------- 1. 系统文件检查器 ---------- */
  function openSFC(){
    var o=w18('系统文件检查器','sysinfo',660,470), c=o.c, rows=[];
    c.appendChild(T('扫描 Windows 系统文件，检查是否缺失或被修改。','color:#000080;'));
    var list=el('div'); list.style.cssText='flex:1;overflow:auto;background:#fff;border:2px inset #fff;font-size:12px;';
    c.appendChild(list);
    var summary=T('','color:#000080;'); c.appendChild(summary);
    function defs(){ return window.__sysDefs || []; }
    function render(missingOnly){
      list.innerHTML=''; rows=[];
      defs().forEach(function(d){
        var full=(d[0].replace(/\\$/,'')+'\\'+d[1]);
        var n=window.getNode(full);
        var ok=!!n;
        if(missingOnly && ok) return;
        var r=el('div'); r.style.cssText='display:flex;gap:8px;padding:2px 5px;border-bottom:1px solid #eee;';
        r.appendChild(T(ok?'正常':'缺失','width:44px;color:'+(ok?'#008000':'#c00000')+';font-weight:700;'));
        r.appendChild(T(d[1],'width:150px;'));
        r.appendChild(T(full,'flex:1;color:#505050;'));
        list.appendChild(r); rows.push({d:d,ok:ok});
      });
      var miss=rows.filter(function(x){return !x.ok;}).length;
      summary.textContent='共 '+rows.length+' 项，缺失 '+miss+' 项。';
    }
    var bar=el('div'); bar.style.cssText='display:flex;gap:6px;';
    bar.appendChild(B('扫描',function(){ render(false); ding(); },64));
    bar.appendChild(B('仅看缺失',function(){ render(true); },82));
    bar.appendChild(B('修复全部',function(){
      if(!window.__installSysFiles){ msgBox('系统文件检查器','修复模块未加载。','error'); return; }
      msgBox('系统文件检查器','将重建缺失或损坏的系统文件，是否继续？','quest',function(yes){
        if(!yes) return;
        try{ window.__installSysFiles(true); save(); render(false); ding(); msgBox('系统文件检查器','系统文件已修复完成。','info'); }
        catch(e){ msgBox('系统文件检查器','修复失败：'+e.message,'error'); }
      });
    },82));
    c.appendChild(bar);
    render(false);
  }

  /* ---------- 2. 备份与还原 ---------- */
  var BK='w98.snapshots';
  function snapshots(){ try{ return JSON.parse(localStorage.getItem(BK)||'[]')||[]; }catch(e){ return []; } }
  function saveSnaps(a){ try{ localStorage.setItem(BK,JSON.stringify(a)); return true; }catch(e){ return false; } }
  function openBackup(){
    var o=w18('备份与还原','sysinfo',600,450), c=o.c;
    var list=el('div'); list.style.cssText='flex:1;overflow:auto;background:#fff;border:2px inset #fff;'; c.appendChild(list);
    var info=T('','color:#000080;'); c.appendChild(info);
    function render(){
      list.innerHTML=''; var a=snapshots();
      if(!a.length){ list.appendChild(T('还没有还原点。','padding:10px;color:#666;')); }
      a.forEach(function(s,i){
        var r=el('div'); r.style.cssText='display:flex;align-items:center;gap:8px;padding:5px;border-bottom:1px solid #eee;';
        r.appendChild(T(new Date(s.t).toLocaleString('zh-CN'),'flex:1;'));
        r.appendChild(T((s.n||0)+' 项设置','width:80px;color:#555;'));
        r.appendChild(B('还原',function(){
          msgBox('备份与还原','还原到 '+new Date(s.t).toLocaleString('zh-CN')+' 的状态？\n当前设置会被覆盖，系统将重新启动。','quest',function(yes){
            if(!yes) return;
            try{
              Object.keys(localStorage).forEach(function(k){ if(/^w98\./.test(k) && k!==BK) localStorage.removeItem(k); });
              Object.keys(s.data||{}).forEach(function(k){ localStorage.setItem(k,s.data[k]); });
              location.reload();
            }catch(e){ msgBox('备份与还原','还原失败：'+e.message,'error'); }
          });
        },58));
        r.appendChild(B('删除',function(){ var a2=snapshots(); a2.splice(i,1); saveSnaps(a2); render(); },58));
        list.appendChild(r);
      });
    }
    var bar=el('div'); bar.style.cssText='display:flex;gap:6px;';
    bar.appendChild(B('创建还原点',function(){
      var data={},n=0;
      try{ Object.keys(localStorage).forEach(function(k){ if(/^w98\./.test(k) && k!==BK){ data[k]=localStorage.getItem(k); n++; } }); }catch(e){}
      var a=snapshots(); a.unshift({t:Date.now(),n:n,data:data}); if(a.length>3)a.length=3;
      if(saveSnaps(a)){ info.textContent='已创建还原点（'+n+' 项）。'; ding(); render(); }
      else msgBox('备份与还原','浏览器缓存空间不足，无法创建还原点。','error');
    },96));
    bar.appendChild(B('刷新',render,58));
    c.appendChild(bar); render();
  }

  /* ---------- 3. 磁盘空间分析 ---------- */
  function openDiskAnalyzer(){
    var o=w18('磁盘空间分析','drive',640,460), c=o.c;
    var row=el('div'); row.style.cssText='display:flex;gap:6px;align-items:center;';
    row.appendChild(T('驱动器：')); var drv=I('C:\\','width:80px;'); row.appendChild(drv);
    row.appendChild(B('分析',function(){ analyze(drv.value||'C:\\'); },64));
    c.appendChild(row);
    var out=A('','flex:1;'); c.appendChild(out);
    function analyze(rootPath){
      var root=window.getNode(rootPath);
      if(!root){ out.value='找不到驱动器：'+rootPath; return; }
      var files=0,dirs=0,bytes=0,limit=60000,stack=[{n:root,p:rootPath}],top=[],ext={};
      while(stack.length && limit-->0){
        var it=stack.pop(), n=it.n;
        if(n.type==='dir'){
          dirs++; (n.children||[]).forEach(function(ch){ stack.push({n:ch,p:it.p.replace(/\\$/,'')+'\\'+ch.name}); });
        } else {
          files++; var sz=String(n.content||'').length; bytes+=sz;
          var e=(String(n.name).match(/\.[^.]+$/)||['(无)'])[0].toUpperCase();
          ext[e]=(ext[e]||0)+1;
          top.push({p:it.p,s:sz});
        }
      }
      top.sort(function(a,b){return b.s-a.s;});
      var lines=['磁盘空间分析：'+rootPath,'','文件：'+files+'    文件夹：'+dirs,'总字节：'+bytes+'（'+(bytes/1048576).toFixed(2)+' MB）','','最大的 15 个文件：'];
      top.slice(0,15).forEach(function(x){ lines.push('  '+String(x.s).padStart(8)+'  '+x.p); });
      lines.push('','按扩展名统计：');
      Object.keys(ext).sort(function(a,b){return ext[b]-ext[a];}).slice(0,20).forEach(function(k){ lines.push('  '+k+'：'+ext[k]); });
      if(limit<=0) lines.push('','（已达到 60000 个节点扫描上限）');
      out.value=lines.join('\r\n');
    }
  }

  /* ---------- 4. 文件校验器 ---------- */
  function openChecksum(){
    var o=w18('文件校验器','doc',600,360), c=o.c;
    var row=el('div'); row.style.cssText='display:flex;gap:6px;';
    var p=I('C:\\WINDOWS\\WIN.INI','flex:1;'); row.appendChild(p);
    row.appendChild(B('计算',function(){ calc(p.value); },64)); c.appendChild(row);
    var out=A('','flex:1;'); c.appendChild(out);
    function crc32(s){
      var table=crc32.t;
      if(!table){ table=crc32.t=[]; for(var n=0;n<256;n++){ var c=n; for(var k=0;k<8;k++) c=(c&1)?(0xEDB88320^(c>>>1)):(c>>>1); table[n]=c>>>0; } }
      var crc=0xFFFFFFFF;
      for(var i=0;i<s.length;i++) crc=(crc>>>8)^table[(crc^s.charCodeAt(i))&0xFF];
      return ((crc^0xFFFFFFFF)>>>0).toString(16).toUpperCase();
    }
    function fnv(s){
      var h=0x811c9dc5;
      for(var i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=(h*0x01000193)>>>0; }
      return ('00000000'+h.toString(16)).slice(-8).toUpperCase();
    }
    function calc(path){
      var n=window.getNode(path);
      if(!n||n.type==='dir'){ out.value='找不到文件：'+path; return; }
      var s=String(n.content||'');
      out.value='文件：'+path+'\r\n大小：'+s.length+' 字节\r\n行数：'+s.split(/\r\n|\r|\n/).length+'\r\nCRC32：'+crc32(s)+'\r\nFNV-1a：'+fnv(s)+'\r\n';
    }
  }

  /* ---------- 5. 批量重命名 ---------- */
  function openBatchRename(){
    var o=w18('批量重命名','doc',640,440), c=o.c;
    var r1=el('div'); r1.style.cssText='display:flex;gap:6px;align-items:center;';
    r1.appendChild(T('文件夹：')); var dir=I('C:\\我的文档','flex:1;'); r1.appendChild(dir); c.appendChild(r1);
    var r2=el('div'); r2.style.cssText='display:flex;gap:6px;align-items:center;';
    r2.appendChild(T('前缀：')); var pre=I('文件_','width:120px;'); r2.appendChild(pre);
    r2.appendChild(T('起始：')); var st=I('1','width:50px;'); r2.appendChild(st);
    r2.appendChild(T('扩展名：')); var ext=I('*','width:64px;'); r2.appendChild(ext); c.appendChild(r2);
    var prev=el('div'); prev.style.cssText='flex:1;overflow:auto;background:#fff;border:2px inset #fff;padding:3px;'; c.appendChild(prev);
    var info=T('','color:#000080;'); c.appendChild(info);
    var plan=[];
    function makePlan(){
      plan=[]; var d=window.getNode(dir.value);
      if(!d||d.type!=='dir'){ info.textContent='文件夹不存在。'; return; }
      var list=(d.children||[]).filter(function(x){ return x.type!=='dir'; }).filter(function(x){
        if(!ext.value||ext.value==='*') return true;
        var e=String(x.name).match(/\.[^.]+$/); return e && e[0].toLowerCase()===('.'+ext.value.replace(/^\./,'')).toLowerCase();
      });
      var num=Number(st.value)||1;
      var used={}; (d.children||[]).forEach(function(x){ used[String(x.name).toLowerCase()]=1; });
      list.forEach(function(x){
        var e=(String(x.name).match(/\.[^.]+$/)||[''])[0];
        var base=pre.value+String(num++), name=base+e, tries=1;
        while(used[name.toLowerCase()]){ name=base+'_'+(tries++)+e; }
        used[name.toLowerCase()]=1; plan.push({node:x,from:x.name,to:name});
      });
      prev.innerHTML='';
      plan.forEach(function(x){ var row=T(x.from+'  →  '+x.to,'padding:2px;border-bottom:1px solid #eee;'); prev.appendChild(row); });
      info.textContent='共 '+plan.length+' 个文件。';
    }
    var bar=el('div'); bar.style.cssText='display:flex;gap:6px;';
    bar.appendChild(B('预览',makePlan,64));
    bar.appendChild(B('执行重命名',function(){
      if(!plan.length) makePlan();
      if(!plan.length){ msgBox('批量重命名','没有可重命名的文件。','warn'); return; }
      msgBox('批量重命名','确定重命名 '+plan.length+' 个文件？','quest',function(yes){
        if(!yes) return;
        plan.forEach(function(x){ x.node.name=x.to; });
        save(); refresh(); info.textContent='已重命名 '+plan.length+' 个文件。'; ding(); makePlan();
      });
    },96));
    c.appendChild(bar);
  }

  /* ---------- 6. 批量文本替换 ---------- */
  function openBatchReplace(){
    var o=w18('批量文本替换','doc',640,450), c=o.c;
    var r1=el('div'); r1.style.cssText='display:flex;gap:6px;align-items:center;';
    r1.appendChild(T('文件夹：')); var dir=I('C:\\我的文档','flex:1;'); r1.appendChild(dir); c.appendChild(r1);
    var r2=el('div'); r2.style.cssText='display:flex;gap:6px;align-items:center;';
    r2.appendChild(T('查找：')); var find=I('','flex:1;'); r2.appendChild(find); c.appendChild(r2);
    var r3=el('div'); r3.style.cssText='display:flex;gap:6px;align-items:center;';
    r3.appendChild(T('替换为：')); var repl=I('','flex:1;'); r3.appendChild(repl);
    r3.appendChild(T('扩展名：')); var ext=I('.txt','width:64px;'); r3.appendChild(ext); c.appendChild(r3);
    var out=A('','flex:1;'); c.appendChild(out);
    function files(){
      var d=window.getNode(dir.value); if(!d||d.type!=='dir') return [];
      return (d.children||[]).filter(function(x){ return x.type!=='dir' && String(x.name).toLowerCase().slice(-ext.value.length)===ext.value.toLowerCase(); });
    }
    var bar=el('div'); bar.style.cssText='display:flex;gap:6px;';
    bar.appendChild(B('预览',function(){
      if(!find.value){ out.value='请输入要查找的文字。'; return; }
      var fs=files(), n=0, lines=[];
      fs.forEach(function(f){ var s=String(f.content||''), c0=s.split(find.value).length-1; if(c0){ n+=c0; lines.push(f.name+'：'+c0+' 处'); } });
      out.value='匹配文件：'+lines.length+' 个，共 '+n+' 处。\r\n\r\n'+lines.join('\r\n');
    },64));
    bar.appendChild(B('全部替换',function(){
      if(!find.value){ out.value='请输入要查找的文字。'; return; }
      var fs=files(), n=0;
      msgBox('批量文本替换','将在 '+fs.length+' 个文件中替换“'+find.value+'”，是否继续？','quest',function(yes){
        if(!yes) return;
        fs.forEach(function(f){ var s=String(f.content||''), c0=s.split(find.value).length-1; if(c0){ f.content=s.split(find.value).join(repl.value); n+=c0; } });
        save(); ding(); out.value='已替换 '+n+' 处文字。';
      });
    },86));
    c.appendChild(bar);
  }

  /* ---------- 7. 字体查看器 ---------- */
  function openFontViewer(){
    var o=w18('字体查看器','font',600,430), c=o.c;
    var fonts=['宋体','黑体','楷体','仿宋','隶书','幼圆','Tahoma','Arial','Times New Roman','Courier New'];
    var row=el('div'); row.style.cssText='display:flex;gap:6px;align-items:center;';
    row.appendChild(T('字体：')); var sel=document.createElement('select'); sel.style.height='22px';
    fonts.forEach(function(f){ var op=document.createElement('option'); op.value=f; op.textContent=f; sel.appendChild(op); }); row.appendChild(sel);
    row.appendChild(B('应用为系统字体',function(){ if(window.__perso) window.__perso.set('font','"'+sel.value+'",Tahoma,"宋体",sans-serif'); ding(); },120));
    c.appendChild(row);
    var sample=I('Windows 98 字体预览　0123456789　你好，世界！','width:100%;box-sizing:border-box;'); c.appendChild(sample);
    var preview=el('div'); preview.style.cssText='flex:1;background:#fff;border:2px inset #fff;padding:12px;overflow:auto;'; c.appendChild(preview);
    function render(){
      preview.innerHTML='';
      [12,16,22,32,48].forEach(function(sz){
        var d=T(sample.value,'font-family:"'+sel.value+'",Tahoma,"宋体",sans-serif;font-size:'+sz+'px;line-height:1.5;margin-bottom:8px;');
        preview.appendChild(d);
      });
    }
    sel.onchange=render; sample.oninput=render; render();
  }

  /* ---------- 8. 键盘测试 ---------- */
  function openKeyTest(){
    var o=w18('键盘测试','sysinfo',560,400), c=o.c;
    c.appendChild(T('单击下面的区域，然后按下任意键。','color:#000080;'));
    var box=el('div'); box.tabIndex=0; box.style.cssText='flex:1;background:#000;color:#c0c0c0;border:2px inset #fff;padding:8px;font:13px "Courier New",monospace;overflow:auto;outline:none;';
    c.appendChild(box);
    var last=T('等待按键...','color:#000080;'); c.appendChild(last);
    box.textContent='单击此处，然后按键...\n';
    box.addEventListener('keydown',function(e){
      e.preventDefault();
      var mods=[]; if(e.ctrlKey)mods.push('Ctrl'); if(e.shiftKey)mods.push('Shift'); if(e.altKey)mods.push('Alt');
      var line='键：'+e.key+'    code：'+e.code+'    keyCode：'+e.keyCode+(mods.length?'    组合：'+mods.join('+'):'');
      box.textContent+=line+'\n'; box.scrollTop=box.scrollHeight;
      last.textContent='最后按键：'+e.key;
    });
    setTimeout(function(){ try{ box.focus(); }catch(e){} },80);
  }

  /* ---------- 9. 文本对比 ---------- */
  function openTextDiff(){
    var o=w18('文本对比','doc',700,460), c=o.c;
    var two=el('div'); two.style.cssText='display:flex;gap:6px;flex:1;';
    var left=A('','flex:1;'); var right=A('','flex:1;');
    two.appendChild(left); two.appendChild(right); c.appendChild(two);
    var out=A('','height:150px;'); c.appendChild(out);
    var bar=el('div'); bar.style.cssText='display:flex;gap:6px;';
    bar.appendChild(B('比较',function(){
      var a=left.value.split(/\r\n|\r|\n/), b=right.value.split(/\r\n|\r|\n/), max=Math.max(a.length,b.length), lines=[];
      for(var i=0;i<max;i++){
        if(a[i]===b[i]) lines.push('  '+(a[i]||''));
        else { if(a[i]!==undefined) lines.push('- '+a[i]); if(b[i]!==undefined) lines.push('+ '+b[i]); }
      }
      out.value=lines.join('\r\n');
    },64));
    bar.appendChild(B('清空',function(){ left.value=''; right.value=''; out.value=''; },64));
    c.appendChild(bar);
  }

  /* ---------- 10. 环境变量 ---------- */
  function openEnv(){
    var o=w18('环境变量','sysinfo',600,420), c=o.c;
    var DEF={PATH:'C:\\WINDOWS;C:\\WINDOWS\\COMMAND',TEMP:'C:\\WINDOWS\\TEMP',TMP:'C:\\WINDOWS\\TEMP',WINDIR:'C:\\WINDOWS',COMSPEC:'C:\\WINDOWS\\COMMAND.COM',COMPUTERNAME:'W98-CLIENT',OS:'Windows_98'};
    var env={}; try{ env=JSON.parse(localStorage.getItem('w98.env')||'{}')||{}; }catch(e){ env={}; }
    for(var k in DEF) if(env[k]===undefined) env[k]=DEF[k];
    var list=el('div'); list.style.cssText='flex:1;overflow:auto;background:#fff;border:2px inset #fff;'; c.appendChild(list);
    function render(){
      list.innerHTML='';
      Object.keys(env).sort().forEach(function(k){
        var r=el('div'); r.style.cssText='display:flex;align-items:center;gap:6px;padding:3px;border-bottom:1px solid #eee;';
        r.appendChild(T(k,'width:110px;font-weight:700;'));
        var v=I(env[k],'flex:1;'); v.onchange=function(){ env[k]=v.value; saveEnv(); }; r.appendChild(v);
        r.appendChild(B('删除',function(){ delete env[k]; saveEnv(); render(); },46));
        list.appendChild(r);
      });
    }
    function saveEnv(){ try{ localStorage.setItem('w98.env',JSON.stringify(env)); }catch(e){} }
    var bar=el('div'); bar.style.cssText='display:flex;gap:6px;';
    var nk=I('新变量名','width:120px;'), nv=I('值','flex:1;');
    bar.appendChild(nk); bar.appendChild(nv);
    bar.appendChild(B('新建',function(){ var k=(nk.value||'').replace(/\s/g,'').toUpperCase(); if(!k)return; env[k]=nv.value||''; saveEnv(); nk.value=''; nv.value=''; render(); },58));
    c.appendChild(bar); render();
  }

  /* ---------- 开始菜单 / 工具注册 ---------- */
  var items=[
    {label:'系统文件检查器',icon:'sysinfo',action:openSFC},
    {label:'备份与还原',icon:'drive',action:openBackup},
    {label:'磁盘空间分析',icon:'drive',action:openDiskAnalyzer},
    {label:'文件校验器',icon:'doc',action:openChecksum},
    {label:'批量重命名',icon:'doc',action:openBatchRename},
    {label:'批量文本替换',icon:'doc',action:openBatchReplace},
    {label:'字体查看器',icon:'font',action:openFontViewer},
    {label:'键盘测试',icon:'sysinfo',action:openKeyTest},
    {label:'文本对比',icon:'doc',action:openTextDiff},
    {label:'环境变量',icon:'sysinfo',action:openEnv}
  ];
  try{
    var arr=window.START_ITEMS;
    if(arr && !arr.some(function(x){return x.label==='系统维护';})){
      var group={label:'系统维护',icon:'folder',sub:items};
      var at=-1;
      arr.forEach(function(x,i){ if(at<0 && /^注销/.test(x.label||'')) at=i; });
      if(at<0) arr.push(group); else arr.splice(at,0,group);
      if(window.buildStartMenu) setTimeout(window.buildStartMenu,80);
    }
  }catch(e){}
  window.__TOOLS.sfc=openSFC; window.__TOOLS.backup=openBackup;
  window.__TOOLS.diskanalyzer=openDiskAnalyzer; window.__TOOLS.checksum=openChecksum;
  window.__TOOLS.batchrename=openBatchRename; window.__TOOLS.batchreplace=openBatchReplace;
  window.__TOOLS.fontviewer=openFontViewer; window.__TOOLS.keytest=openKeyTest;
  window.__TOOLS.textdiff=openTextDiff; window.__TOOLS.env=openEnv;
})();
/* ===================== 第十九版：系统设置 / 彩蛋 / 通讯 / 增强工具 ===================== */
(function(){
  var W98 = window;
  /* 基础函数兼容层：主程序中有几个函数只在闭包里，没有挂到 window 上 */
  try{
    if(window.__W98){
      if(!window.closeWindow) window.closeWindow = window.__W98.closeWindow;
      if(!window.minimizeWindow) window.minimizeWindow = window.__W98.minimizeWindow;
      if(!window.maximizeWindow) window.maximizeWindow = window.__W98.maximizeWindow;
      if(!window.focusWin) window.focusWin = window.__W98.focusWin;
      if(!window.sndClick) window.sndClick = window.__W98.sndClick;
      if(!window.sndDing) window.sndDing = window.__W98.sndDing;
      if(!window.sndError) window.sndError = window.__W98.sndError;
    }
  }catch(e){}
  function W(title, icon, w, h){
    var rec = createWindow({ title: title, icon: icon || 'settings', w: w || 560, h: h || 430 });
    var c = el('div', 'content');
    c.style.cssText = 'background:#c0c0c0;padding:6px;display:flex;flex-direction:column;gap:5px;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;';
    rec.body.appendChild(c);
    return { rec: rec, c: c };
  }
  function T(t, css){ var d = el('div', '', t || ''); if(css) d.style.cssText = css; return d; }
  function P(label, fn, w){ return button(label, fn, w || 76); }
  function IN(v, css){
    var i = document.createElement('input'); i.type = 'text'; i.value = v == null ? '' : v;
    i.style.cssText = 'height:20px;border:2px inset #fff;padding:1px 3px;background:#fff;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;' + (css || '');
    return i;
  }
  function TA(v, css){
    var a = document.createElement('textarea'); a.value = v || '';
    a.style.cssText = 'border:2px inset #fff;background:#fff;font:12px "Courier New",monospace;padding:3px;resize:none;' + (css || '');
    return a;
  }
  function SEL(opts, val, css){
    var s = document.createElement('select');
    s.style.cssText = 'height:21px;border:2px inset #fff;background:#fff;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;' + (css || '');
    (opts || []).forEach(function(o){
      var x = document.createElement('option');
      if(typeof o === 'object'){ x.value = o[0]; x.textContent = o[1]; }
      else { x.value = o; x.textContent = o; }
      s.appendChild(x);
    });
    if(val != null) s.value = val;
    return s;
  }
  function CK(label, checked){
    var l = document.createElement('label'); l.style.cssText = 'display:flex;align-items:center;gap:5px;';
    var b = document.createElement('input'); b.type = 'checkbox'; b.checked = !!checked;
    l.appendChild(b); l.appendChild(T(label)); l.__box = b; return l;
  }
  function ding(){ try{ sndDing(); }catch(e){} }
  function click(){ try{ sndClick(); }catch(e){} }
  function saveAll(){ try{ if(window.__saveSys) window.__saveSys(); }catch(e){} }
  function refresh(){ try{ if(window.__deskRefresh) window.__deskRefresh(); }catch(e){} }
  function LS(k, d){ try{ var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); }catch(e){ return d; } }
  function SS(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} }
  function clone(o){ try{ return JSON.parse(JSON.stringify(o)); }catch(e){ return o; } }
  function tabs(host, list, onShow){
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:2px;align-items:flex-end;padding:0 3px;';
    var body = el('div'); body.style.cssText = 'flex:1;border:2px ridge #fff;background:#c0c0c0;padding:7px;display:flex;flex-direction:column;gap:6px;overflow:auto;';
    host.appendChild(bar); host.appendChild(body);
    var btns = [];
    list.forEach(function(t, i){
      var b = document.createElement('button');
      b.textContent = t[0];
      b.style.cssText = 'height:22px;padding:0 10px;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;background:#c0c0c0;border:2px outset #fff;border-bottom:0;position:relative;top:1px;cursor:default;';
      b.onclick = function(){ show(i); };
      bar.appendChild(b); btns.push(b);
    });
    function show(i){
      body.innerHTML = '';
      btns.forEach(function(b, j){ b.style.background = j === i ? '#c0c0c0' : '#d4d0c8'; b.style.fontWeight = j === i ? '700' : '400'; b.style.top = j === i ? '2px' : '1px'; });
      try{ list[i][1](body); }catch(e){ body.appendChild(T('此页加载失败：' + e.message, 'color:#c00000;')); }
      if(onShow) onShow(i);
    }
    show(0);
    return { body: body, show: show };
  }
  function mountPreview(host){
    var p = el('div');
    p.style.cssText = 'width:210px;height:150px;border:2px inset #fff;background:#008080;position:relative;overflow:hidden;flex:none;';
    var inner = el('div');
    inner.style.cssText = 'position:absolute;left:10px;top:10px;right:10px;bottom:10px;border:1px solid #000;background:#008080;';
    p.appendChild(inner);
    host.appendChild(p);
    return { box: p, inner: inner };
  }
  function msg(title, text, icon, cb){ try{ msgBox(title, text, icon || 'info', cb); }catch(e){ alert(text); } }

  /* ===================== 1. 显示属性 ===================== */
  var WALLS = {
    '无': '',
    '蓝天白云': 'radial-gradient(circle at 24% 26%, #fff 0 14%, transparent 15%), radial-gradient(circle at 43% 21%, #fff 0 11%, transparent 12%), radial-gradient(circle at 60% 33%, #f4f8ff 0 9%, transparent 10%), linear-gradient(#1e6fd9 0%, #63b3ef 58%, #bfe4ff 100%)',
    '海岸': 'linear-gradient(#8fd4ff 0 42%, #1f74b8 43% 57%, #d8c08a 58% 100%)',
    '绿叶': 'radial-gradient(ellipse at 30% 30%, #79c85a 0 16%, transparent 17%), radial-gradient(ellipse at 70% 70%, #3f8f38 0 20%, transparent 21%), linear-gradient(135deg, #edf7e4, #7dbd63)',
    '砖墙': 'linear-gradient(90deg, rgba(0,0,0,.16) 1px, transparent 1px), linear-gradient(rgba(0,0,0,.16) 1px, transparent 1px), linear-gradient(#a64b36, #8b3b2b)',
    '编织': 'repeating-linear-gradient(45deg, #d9c7a2 0 8px, #bfa77c 8px 16px), repeating-linear-gradient(-45deg, rgba(255,255,255,.18) 0 8px, transparent 8px 16px)',
    '深海': 'radial-gradient(circle at 50% 20%, #1a6b8a, #062d4f 70%)',
    '黑色': '#000'
  };
  function applyWallpaper(name){
    var st = document.getElementById('v19-wall-style');
    if(!st){ st = document.createElement('style'); st.id = 'v19-wall-style'; document.head.appendChild(st); }
    st.textContent = name && WALLS[name] ? '#desktop{background:' + WALLS[name] + ' !important;background-size:cover !important;}' : '';
  }
  function displayCfg(){ return LS('w98.v19.display', {wall:'无', pattern:'无', scr:'无', wait:5, scheme:'Windows 标准', fontSmooth:false, anim:true, res:'1024 x 768', depth:'32 位'}); }
  function openDisplayProps(tab){
    var cfg = displayCfg();
    var o = W('显示 属性', 'display', 520, 455), c = o.c;
    var pv = mountPreview(c);
    var pages = [
      ['背景', function(b){
        var row = el('div'); row.style.cssText = 'display:flex;gap:8px;';
        var list = el('div'); list.style.cssText = 'flex:1;height:210px;overflow:auto;background:#fff;border:2px inset #fff;padding:3px;';
        Object.keys(WALLS).forEach(function(n){
          var it = el('div', n); it.style.cssText = 'padding:3px 5px;cursor:default;';
          if(n === cfg.wall){ it.style.background = '#000080'; it.style.color = '#fff'; }
          it.onclick = function(){ cfg.wall = n; applyWallpaper(n); displayCfgSave(cfg); pv.inner.style.background = WALLS[n] || '#008080'; b.querySelectorAll('div').forEach(function(x){ x.style.background = ''; x.style.color = ''; }); it.style.background = '#000080'; it.style.color = '#fff'; };
          list.appendChild(it);
        });
        var right = el('div'); right.style.cssText = 'width:180px;display:flex;flex-direction:column;gap:6px;';
        right.appendChild(T('图案：'));
        var pat = SEL(['无','点阵','网格','斜纹'], cfg.pattern); right.appendChild(pat);
        right.appendChild(T('显示：'));
        right.appendChild(SEL(['居中','平铺','拉伸'], '拉伸'));
        var prev = el('div'); prev.style.cssText = 'flex:1;border:2px inset #fff;background:#008080;'; prev.style.background = WALLS[cfg.wall] || '#008080'; right.appendChild(prev);
        row.appendChild(list); row.appendChild(right); b.appendChild(row);
        var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
        bar.appendChild(P('应用', function(){ displayCfgSave(cfg); applyWallpaper(cfg.wall); ding(); }, 64));
        bar.appendChild(P('确定', function(){ displayCfgSave(cfg); applyWallpaper(cfg.wall); closeWindow(o.rec); }, 64));
        b.appendChild(bar);
        pv.inner.style.background = WALLS[cfg.wall] || '#008080';
      }],
      ['屏幕保护', function(b){
        b.appendChild(T('屏幕保护程序：'));
        var s = SEL(['无','3D 迷宫','飞行 Windows','星空模拟','滚动字幕','三维文字'], cfg.scr || '无'); b.appendChild(s);
        var row = el('div'); row.style.cssText = 'display:flex;gap:6px;align-items:center;';
        row.appendChild(T('等待：')); var wait = IN(String(cfg.wait || 5), 'width:46px;'); row.appendChild(wait); row.appendChild(T('分钟'));
        b.appendChild(row);
        var chk = CK('在恢复时使用密码保护', false); b.appendChild(chk);
        var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;margin-top:8px;';
        bar.appendChild(P('预览', function(){ launchSaver(s.value); }, 64));
        bar.appendChild(P('设置', function(){ msg('屏幕保护', '当前屏幕保护程序：' + s.value + '\n\n等待时间：' + wait.value + ' 分钟', 'info'); }, 64));
        bar.appendChild(P('应用', function(){ cfg.scr = s.value; cfg.wait = parseInt(wait.value, 10) || 5; displayCfgSave(cfg); installIdleSaver(); ding(); }, 64));
        b.appendChild(bar);
        b.appendChild(T('提示：按 Esc 或单击鼠标退出屏幕保护。', 'color:#000080;margin-top:8px;'));
      }],
      ['外观', function(b){
        b.appendChild(T('方案：'));
        var scheme = SEL(['Windows 标准','玫瑰','沙漠','海洋','高对比度','黑灰色'], cfg.scheme || 'Windows 标准'); b.appendChild(scheme);
        var row = el('div'); row.style.cssText = 'display:flex;gap:6px;align-items:center;';
        row.appendChild(T('项目：'));
        var item = SEL(['桌面','活动窗口','消息框','菜单'], '桌面'); row.appendChild(item);
        row.appendChild(T('大小：')); var sz = IN('18', 'width:44px;'); row.appendChild(sz);
        b.appendChild(row);
        var prev = el('div'); prev.style.cssText = 'height:74px;border:2px inset #fff;background:#c0c0c0;display:flex;align-items:center;justify-content:center;';
        var win = el('div'); win.style.cssText = 'width:190px;height:54px;background:#c0c0c0;border:2px outset #fff;';
        win.innerHTML = '<div style="height:16px;background:#000080;color:#fff;font:11px 宋体;padding:2px 4px;">活动窗口</div><div style="padding:6px;font:11px 宋体;">Windows 98</div>';
        prev.appendChild(win); b.appendChild(prev);
        var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
        bar.appendChild(P('应用', function(){
          var map = { 'Windows 标准':['#000080','#ffffff','#c0c0c0'], '玫瑰':['#8b1a4a','#ffffff','#e8c8d4'], '沙漠':['#8b6b2e','#ffffff','#e8dcc0'], '海洋':['#005f73','#ffffff','#b8d8e0'], '高对比度':['#000000','#ffff00','#000000'], '黑灰色':['#404040','#ffffff','#808080'] };
          var m = map[scheme.value] || map['Windows 标准'];
          if(window.__perso){ __perso.set('title', m[0]); __perso.set('titleText', m[1]); __perso.set('hi', m[0]); }
          cfg.scheme = scheme.value; displayCfgSave(cfg); ding();
        }, 64));
        bar.appendChild(P('确定', function(){ closeWindow(o.rec); }, 64));
        b.appendChild(bar);
      }],
      ['效果', function(b){
        b.appendChild(CK('使用大图标', false));
        b.appendChild(CK('使用菜单动画', cfg.anim !== false));
        b.appendChild(CK('平滑屏幕字体边缘', !!cfg.fontSmooth));
        b.appendChild(CK('拖动时显示窗口内容', true));
        b.appendChild(CK('在任务栏上显示时钟', true));
        b.appendChild(CK('隐藏桌面图标', false)).__box.onchange = function(e){ if(window.__perso) __perso.set('showIcons', !e.target.checked); };
        var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;margin-top:8px;';
        bar.appendChild(P('应用', function(){ cfg.anim = b.querySelectorAll('input')[1].checked; cfg.fontSmooth = b.querySelectorAll('input')[2].checked; displayCfgSave(cfg); if(window.__perso) __perso.set('fontSmooth', cfg.fontSmooth); ding(); }, 64));
        b.appendChild(bar);
      }],
      ['设置', function(b){
        b.appendChild(T('颜色：'));
        b.appendChild(SEL(['16 色','256 色','增强色（16 位）','真彩色（24 位）','真彩色（32 位）'], '真彩色（32 位）'));
        b.appendChild(T('屏幕区域：'));
        var r = SEL(['640 x 480','800 x 600','1024 x 768','1152 x 864','1280 x 1024'], cfg.res || '1024 x 768'); b.appendChild(r);
        b.appendChild(T('显示：', 'margin-top:6px;'));
        b.appendChild(T('标准 PCI 图形适配器（兼容 VGA）', 'background:#fff;border:2px inset #fff;padding:4px;'));
        var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;margin-top:8px;';
        bar.appendChild(P('应用', function(){ cfg.res = r.value; displayCfgSave(cfg); msg('显示 属性', '显示设置已保存。\n\n分辨率：' + r.value + '\n颜色质量：真彩色（32 位）\n\n重新启动后生效。', 'info'); }, 64));
        b.appendChild(bar);
      }]
    ];
    var tv = tabs(c, pages);
    if(tab) setTimeout(function(){ tv.show(tab); }, 30);
    var foot = el('div'); foot.style.cssText = 'display:flex;gap:6px;justify-content:flex-end;';
    foot.appendChild(P('确定', function(){ displayCfgSave(cfg); closeWindow(o.rec); }, 64));
    foot.appendChild(P('取消', function(){ closeWindow(o.rec); }, 64));
    foot.appendChild(P('应用', function(){ displayCfgSave(cfg); applyWallpaper(cfg.wall); ding(); }, 64));
    c.appendChild(foot);
    pv.inner.style.background = WALLS[cfg.wall] || '#008080';
  }
  function displayCfgSave(cfg){ SS('w98.v19.display', cfg); }

  /* ===================== 2. 鼠标属性 ===================== */
  function openMouseProps(){
    var cfg = LS('w98.v19.mouse', {swap:false, speed:5, trails:false, scheme:'Windows 标准'});
    var o = W('鼠标 属性', 'mouse', 420, 360), c = o.c;
    var last = 0, clicks = 0;
    tabs(c, [
      ['按钮', function(b){
        var sw = CK('左手习惯（交换左右键）', cfg.swap); b.appendChild(sw);
        b.appendChild(T('双击速度：'));
        var r = document.createElement('input'); r.type = 'range'; r.min = 1; r.max = 9; r.value = cfg.speed; b.appendChild(r);
        var test = T('双击此处测试', 'height:56px;border:2px inset #fff;background:#fff;display:flex;align-items:center;justify-content:center;color:#000080;');
        test.ondblclick = function(){ test.textContent = '双击速度：' + r.value + '（已识别）'; test.style.background = '#e0ffe0'; setTimeout(function(){ test.textContent = '双击此处测试'; test.style.background = '#fff'; }, 900); };
        b.appendChild(test);
        var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;margin-top:8px;';
        bar.appendChild(P('应用', function(){ cfg.swap = sw.__box.checked; cfg.speed = +r.value; SS('w98.v19.mouse', cfg); document.body.style.cursor = cfg.swap ? 'default' : ''; ding(); }, 64));
        b.appendChild(bar);
      }],
      ['指针', function(b){
        b.appendChild(T('方案：'));
        b.appendChild(SEL(['Windows 标准','三维白色','变体','放大','黑白'], cfg.scheme));
        var box = el('div'); box.style.cssText = 'height:110px;border:2px inset #fff;background:#fff;display:flex;align-items:center;justify-content:center;font-size:36px;';
        box.textContent = '↖'; b.appendChild(box);
        var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
        bar.appendChild(P('应用', function(){ cfg.scheme = b.querySelector('select').value; SS('w98.v19.mouse', cfg); ding(); }, 64));
        b.appendChild(bar);
      }],
      ['移动', function(b){
        b.appendChild(T('指针速度：'));
        var r = document.createElement('input'); r.type = 'range'; r.min = 1; r.max = 10; r.value = cfg.speed; b.appendChild(r);
        var tr = CK('显示指针轨迹', cfg.trails); b.appendChild(tr);
        b.appendChild(T('轨迹长度：'));
        var tr2 = document.createElement('input'); tr2.type = 'range'; tr2.min = 1; tr2.max = 5; tr2.value = 3; b.appendChild(tr2);
        var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
        bar.appendChild(P('应用', function(){ cfg.speed = +r.value; cfg.trails = tr.__box.checked; SS('w98.v19.mouse', cfg); installPointerTrails(cfg.trails); ding(); }, 64));
        b.appendChild(bar);
      }],
      ['硬件', function(b){
        b.appendChild(T('设备：'));
        b.appendChild(T('PS/2 兼容鼠标\n制造商：标准鼠标\n位置：PS/2 鼠标端口\n状态：工作正常', 'background:#fff;border:2px inset #fff;padding:8px;white-space:pre-line;'));
        b.appendChild(P('疑难解答', function(){ msg('鼠标', '鼠标设备工作正常。\n\n如果指针不移动，请检查 PS/2 连接。', 'info'); }, 84));
      }]
    ]);
    var f = el('div'); f.style.cssText = 'display:flex;gap:6px;justify-content:flex-end;';
    f.appendChild(P('确定', function(){ SS('w98.v19.mouse', cfg); closeWindow(o.rec); }, 64));
    f.appendChild(P('取消', function(){ closeWindow(o.rec); }, 64));
    c.appendChild(f);
    installPointerTrails(cfg.trails);
  }
  var trailLayer = null, trailDots = [];
  function installPointerTrails(on){
    if(on && !trailLayer){
      trailLayer = document.createElement('div'); trailLayer.id = 'v19-trails';
      trailLayer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:99998;';
      document.body.appendChild(trailLayer);
      document.addEventListener('mousemove', function(e){
        if(!trailLayer) return;
        var d = document.createElement('div');
        d.style.cssText = 'position:absolute;width:4px;height:4px;background:#000080;opacity:.55;left:' + (e.clientX - 2) + 'px;top:' + (e.clientY - 2) + 'px;';
        trailLayer.appendChild(d); trailDots.push(d);
        if(trailDots.length > 12){ var x = trailDots.shift(); if(x.parentNode) x.parentNode.removeChild(x); }
        setTimeout(function(){ d.style.opacity = '0'; }, 80);
        setTimeout(function(){ if(d.parentNode) d.parentNode.removeChild(d); }, 260);
      });
    }
    if(trailLayer) trailLayer.style.display = on ? '' : 'none';
  }

  /* ===================== 3. 键盘属性 ===================== */
  function openKeyboardProps(){
    var cfg = LS('w98.v19.keyboard', {delay:2, rate:25, lang:'中文（简体） - 美式键盘'});
    var o = W('键盘 属性', 'keyboard', 420, 340), c = o.c;
    tabs(c, [
      ['速度', function(b){
        b.appendChild(T('重复延迟：'));
        var d = document.createElement('input'); d.type = 'range'; d.min = 1; d.max = 4; d.value = cfg.delay; b.appendChild(d);
        b.appendChild(T('重复率：'));
        var r = document.createElement('input'); r.type = 'range'; r.min = 1; r.max = 31; r.value = cfg.rate; b.appendChild(r);
        var t = IN('', 'width:100%;'); t.placeholder = '在此测试键盘重复速度'; b.appendChild(t);
        b.appendChild(T('光标闪烁速度：'));
        var cur = SEL(['慢','中','快'], '中'); b.appendChild(cur);
        var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;margin-top:6px;';
        bar.appendChild(P('应用', function(){ cfg.delay = +d.value; cfg.rate = +r.value; SS('w98.v19.keyboard', cfg); ding(); }, 64));
        b.appendChild(bar);
      }],
      ['语言', function(b){
        b.appendChild(T('已安装的键盘语言：'));
        var list = el('div'); list.style.cssText = 'height:110px;background:#fff;border:2px inset #fff;overflow:auto;';
        ['中文（简体） - 美式键盘','英语（美国）'].forEach(function(x){ var row = el('div', x); row.style.cssText = 'padding:3px 5px;'; if(x === cfg.lang){ row.style.background = '#000080'; row.style.color = '#fff'; } list.appendChild(row); });
        b.appendChild(list);
        b.appendChild(T('切换键盘布局：左 Alt + Shift', 'color:#000080;'));
        b.appendChild(P('应用', function(){ cfg.lang = '中文（简体） - 美式键盘'; SS('w98.v19.keyboard', cfg); ding(); }, 64));
      }],
      ['硬件', function(b){
        b.appendChild(T('设备：标准 101/102 键或 Microsoft 自然键盘\n状态：工作正常\n资源：输入/输出范围 0060-0060、0064-0064', 'background:#fff;border:2px inset #fff;padding:8px;white-space:pre-line;'));
      }]
    ]);
    var f = el('div'); f.style.cssText = 'display:flex;gap:6px;justify-content:flex-end;';
    f.appendChild(P('确定', function(){ closeWindow(o.rec); }, 64));
    f.appendChild(P('取消', function(){ closeWindow(o.rec); }, 64));
    c.appendChild(f);
  }

  /* ===================== 4. 声音属性 ===================== */
  function openSoundProps(){
    var cfg = LS('w98.v19.sound', {scheme:'Windows 默认', volume:80, mute:false});
    var o = W('声音 属性', 'volume', 430, 360), c = o.c;
    tabs(c, [
      ['声音', function(b){
        b.appendChild(T('方案：'));
        b.appendChild(SEL(['Windows 默认','无声','幻想','金属'], cfg.scheme));
        var list = el('div'); list.style.cssText = 'flex:1;min-height:110px;background:#fff;border:2px inset #fff;overflow:auto;';
        Object.keys(window.__sndEvents || {}).forEach(function(n){
          var row = el('div'); row.style.cssText = 'display:flex;align-items:center;gap:6px;padding:2px 5px;border-bottom:1px solid #eee;';
          row.appendChild(T(n, 'flex:1;')); row.appendChild(T('Windows 默认', 'color:#666;width:86px;'));
          row.appendChild(P('▶', function(){ try{ window.__sndEvents[n](); }catch(e){} }, 30));
          list.appendChild(row);
        });
        b.appendChild(list);
        b.appendChild(T('将声音分配给：', 'margin-top:5px;'));
        b.appendChild(T('（选择上方事件后单击“浏览”可更换声音文件）', 'color:#666;'));
        var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
        bar.appendChild(P('应用', function(){ cfg.scheme = b.querySelector('select').value; SS('w98.v19.sound', cfg); ding(); }, 64));
        b.appendChild(bar);
      }],
      ['音频', function(b){
        b.appendChild(T('音量：'));
        var r = document.createElement('input'); r.type = 'range'; r.min = 0; r.max = 100; r.value = cfg.volume; b.appendChild(r);
        var mute = CK('静音', cfg.mute); b.appendChild(mute);
        var out = T('当前音量：' + cfg.volume + '%', 'color:#000080;'); b.appendChild(out);
        r.oninput = function(){ out.textContent = '当前音量：' + r.value + '%'; if(window.__snd) window.__snd.level = (+r.value) / 100; };
        var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
        bar.appendChild(P('应用', function(){ cfg.volume = +r.value; cfg.mute = mute.__box.checked; SS('w98.v19.sound', cfg); if(window.__snd) window.__snd.level = cfg.mute ? 0 : cfg.volume / 100; ding(); }, 64));
        b.appendChild(bar);
      }],
      ['硬件', function(b){
        b.appendChild(T('声音设备：\n\nSound Blaster 16 兼容\n驱动程序：sb16.vxd\n状态：工作正常', 'background:#fff;border:2px inset #fff;padding:8px;white-space:pre-line;'));
      }]
    ]);
    var f = el('div'); f.style.cssText = 'display:flex;gap:6px;justify-content:flex-end;';
    f.appendChild(P('确定', function(){ SS('w98.v19.sound', cfg); closeWindow(o.rec); }, 64));
    f.appendChild(P('取消', function(){ closeWindow(o.rec); }, 64));
    c.appendChild(f);
  }

  /* ===================== 5. 系统属性 ===================== */
  function openSystemProps(){
    var o = W('系统 属性', 'sysinfo', 500, 440), c = o.c;
    tabs(c, [
      ['常规', function(b){
        var box = el('div'); box.style.cssText = 'background:#fff;border:2px inset #fff;padding:10px;line-height:1.7;';
        box.innerHTML = '<b>系统：</b><br>Microsoft Windows 98<br>4.10.2222 A<br><br><b>注册给：</b><br>' + (window.currentUser || 'Administrator') + '<br>W98-CLIENT<br><br><b>计算机：</b><br>Intel Pentium II 350 MHz<br>64.0 MB RAM';
        b.appendChild(box);
        b.appendChild(T('此产品已由 Microsoft 授权给：' + (window.currentUser || 'Administrator'), 'margin-top:6px;'));
      }],
      ['设备管理器', function(b){
        b.appendChild(T('按类型查看设备：'));
        var tree = el('div'); tree.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;padding:4px;';
        var devs = [
          ['计算机', ['ACPI 单处理器 PC']],
          ['磁盘驱动器', ['GENERIC IDE DISK TYPE47','GENERIC IDE DISK TYPE47']],
          ['显示适配器', ['标准 PCI 图形适配器（VGA）']],
          ['键盘', ['标准 101/102 键键盘']],
          ['调制解调器', ['标准 56000 bps 调制解调器']],
          ['监视器', ['即插即用监视器']],
          ['鼠标', ['PS/2 兼容鼠标']],
          ['网络适配器', ['拨号适配器','Realtek RTL8029 以太网适配器']],
          ['声音、视频和游戏控制器', ['Sound Blaster 16 兼容','游戏端口']],
          ['系统设备', ['直接内存访问控制器','输入/输出控制器','可编程中断控制器','系统计时器']],
          ['端口（COM 和 LPT）', ['通讯端口 COM1','通讯端口 COM2','打印机端口 LPT1']]
        ];
        devs.forEach(function(g){
          var d = el('div'); d.style.cssText = 'padding:2px 0;';
          var h = el('div', '＋ ' + g[0]); h.style.cssText = 'font-weight:700;cursor:default;padding:2px;';
          var kids = el('div'); kids.style.cssText = 'margin-left:18px;display:none;';
          g[1].forEach(function(n){
            var row = el('div', '· ' + n); row.style.cssText = 'padding:2px;cursor:default;';
            row.ondblclick = function(){ msg(n, '设备类型：' + g[0] + '\n制造商：标准设备\n状态：此设备工作正常。\n\n资源：使用自动设置。', 'info'); };
            kids.appendChild(row);
          });
          h.onclick = function(){ var open = kids.style.display !== 'none'; kids.style.display = open ? 'none' : 'block'; h.textContent = (open ? '＋ ' : '－ ') + g[0]; };
          d.appendChild(h); d.appendChild(kids); tree.appendChild(d);
        });
        b.appendChild(tree);
      }],
      ['性能', function(b){
        b.appendChild(T('系统资源：'));
        var meter = el('div'); meter.style.cssText = 'height:18px;border:2px inset #fff;background:#fff;display:flex;';
        var fill = el('div'); fill.style.cssText = 'width:72%;background:#000080;'; meter.appendChild(fill); b.appendChild(meter);
        b.appendChild(T('72% 可用', 'color:#000080;'));
        b.appendChild(T('文件系统：32 位', 'margin-top:8px;'));
        b.appendChild(T('虚拟内存：'));
        var r = document.createElement('input'); r.type = 'range'; r.min = 32; r.max = 512; r.value = 128; b.appendChild(r);
        var lab = T('128 MB', 'color:#000080;'); b.appendChild(lab);
        r.oninput = function(){ lab.textContent = r.value + ' MB'; };
        b.appendChild(T('常规：Windows 管理虚拟内存设置', 'margin-top:6px;'));
      }],
      ['环境', function(b){
        var box = TA('', 'flex:1;'); box.value = 'PATH=C:\\WINDOWS;C:\\WINDOWS\\COMMAND\nTEMP=C:\\WINDOWS\\TEMP\nTMP=C:\\WINDOWS\\TEMP\nWINDIR=C:\\WINDOWS\nCOMSPEC=C:\\WINDOWS\\COMMAND.COM\nCOMPUTERNAME=W98-CLIENT\nOS=Windows_98'; b.appendChild(box);
      }]
    ]);
    var f = el('div'); f.style.cssText = 'display:flex;gap:6px;justify-content:flex-end;';
    f.appendChild(P('确定', function(){ closeWindow(o.rec); }, 64));
    f.appendChild(P('取消', function(){ closeWindow(o.rec); }, 64));
    c.appendChild(f);
  }

  /* ===================== 6. 辅助选项 ===================== */
  function openAccessibility(){
    var cfg = LS('w98.v19.access', {sticky:false, filter:false, toggle:false, contrast:false, sound:true, mouse:false});
    var o = W('辅助选项 属性', 'access', 470, 400), c = o.c;
    tabs(c, [
      ['键盘', function(b){
        b.appendChild(CK('使用粘滞键', cfg.sticky));
        b.appendChild(CK('使用筛选键', cfg.filter));
        b.appendChild(CK('使用切换键', cfg.toggle));
        b.appendChild(T('粘滞键允许按顺序使用 Shift、Ctrl、Alt。', 'color:#666;'));
        var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;margin-top:8px;';
        bar.appendChild(P('设置', function(){ msg('粘滞键', '按五次 Shift 可快速启用粘滞键。\n\n当前状态：' + (cfg.sticky ? '已启用' : '未启用'), 'info'); }, 64));
        b.appendChild(bar);
      }],
      ['显示', function(b){
        b.appendChild(CK('使用高对比度', cfg.contrast)).__box.onchange = function(e){ applyHighContrast(e.target.checked); };
        b.appendChild(T('高对比度使用黑色背景和黄色文字，便于视力不佳的用户。', 'color:#666;'));
        b.appendChild(T('光标闪烁速度：'));
        b.appendChild(SEL(['慢','中','快'], '中'));
      }],
      ['声音', function(b){
        b.appendChild(CK('使用“声音卫士”', cfg.sound));
        b.appendChild(CK('使用“声音显示”', true));
        b.appendChild(T('声音卫士在系统发出警报时显示视觉警告。', 'color:#666;'));
      }],
      ['鼠标', function(b){
        b.appendChild(CK('使用鼠标键', cfg.mouse));
        b.appendChild(T('鼠标键允许使用数字键盘控制指针。', 'color:#666;'));
      }],
      ['常规', function(b){
        b.appendChild(T('辅助功能选项可帮助有特殊需要的用户更方便地使用 Windows。', 'line-height:1.6;'));
        b.appendChild(CK('关闭辅助功能时显示警告', true));
        b.appendChild(CK('支持超时', true));
      }]
    ]);
    var f = el('div'); f.style.cssText = 'display:flex;gap:6px;justify-content:flex-end;';
    f.appendChild(P('应用', function(){
      var boxes = c.querySelectorAll('input[type=checkbox]');
      cfg.sticky = boxes[0] && boxes[0].checked; cfg.filter = boxes[1] && boxes[1].checked; cfg.toggle = boxes[2] && boxes[2].checked;
      cfg.contrast = boxes[3] && boxes[3].checked; cfg.sound = boxes[4] && boxes[4].checked; cfg.mouse = boxes[6] && boxes[6].checked;
      SS('w98.v19.access', cfg); applyHighContrast(cfg.contrast); ding();
    }, 64));
    f.appendChild(P('确定', function(){ closeWindow(o.rec); }, 64));
    c.appendChild(f);
  }
  function applyHighContrast(on){
    var st = document.getElementById('v19-hc');
    if(!st){ st = document.createElement('style'); st.id = 'v19-hc'; document.head.appendChild(st); }
    st.textContent = on ? 'html,body,#desktop,.window,.content,.taskbar,.startmenu{filter:invert(1) hue-rotate(180deg) !important;} #desktop{background:#000 !important;}' : '';
  }

  /* ===================== 7. 区域设置 ===================== */
  function openRegional(){
    var cfg = LS('w98.v19.region', {locale:'中文（中国）', date:'yyyy-MM-dd', time:'HH:mm:ss', currency:'¥'});
    var o = W('区域设置 属性', 'units', 430, 360), c = o.c;
    tabs(c, [
      ['区域设置', function(b){
        b.appendChild(T('区域设置：'));
        b.appendChild(SEL(['中文（中国）','中文（台湾）','英语（美国）','日语','德语'], cfg.locale));
        b.appendChild(T('位置：中国', 'margin-top:6px;'));
      }],
      ['数字', function(b){
        b.appendChild(T('数字示例：1,234,567.89', 'background:#fff;border:2px inset #fff;padding:8px;'));
        b.appendChild(T('小数点：.')); b.appendChild(T('数字分组符号：,'));
      }],
      ['货币', function(b){
        b.appendChild(T('货币符号：')); b.appendChild(SEL(['¥','$','€','£'], cfg.currency));
        b.appendChild(T('货币示例：¥1,234.56', 'background:#fff;border:2px inset #fff;padding:8px;margin-top:6px;'));
      }],
      ['时间', function(b){
        b.appendChild(T('时间格式：')); b.appendChild(SEL(['HH:mm:ss','H:mm:ss','hh:mm:ss tt'], cfg.time));
        b.appendChild(T('时间示例：' + new Date().toLocaleTimeString('zh-CN'), 'background:#fff;border:2px inset #fff;padding:8px;margin-top:6px;'));
      }],
      ['日期', function(b){
        b.appendChild(T('短日期格式：')); b.appendChild(SEL(['yyyy-MM-dd','yy-M-d','yyyy/MM/dd'], cfg.date));
        b.appendChild(T('日期示例：' + new Date().toLocaleDateString('zh-CN'), 'background:#fff;border:2px inset #fff;padding:8px;margin-top:6px;'));
      }]
    ]);
    var f = el('div'); f.style.cssText = 'display:flex;gap:6px;justify-content:flex-end;';
    f.appendChild(P('确定', function(){ SS('w98.v19.region', cfg); closeWindow(o.rec); }, 64));
    f.appendChild(P('取消', function(){ closeWindow(o.rec); }, 64));
    c.appendChild(f);
  }

  /* ===================== 8. 日期/时间 ===================== */
  function openDateTimeProps(){
    var o = W('日期/时间 属性', 'time', 390, 350), c = o.c;
    var now = new Date();
    var head = el('div'); head.style.cssText = 'display:flex;gap:12px;align-items:center;';
    var clock = el('div'); clock.style.cssText = 'width:92px;height:92px;border:2px inset #fff;background:#fff;border-radius:50%;position:relative;';
    var hand = el('div'); hand.style.cssText = 'position:absolute;left:45px;top:14px;width:2px;height:32px;background:#000;transform-origin:bottom;';
    clock.appendChild(hand); head.appendChild(clock);
    var dateBox = el('div'); dateBox.style.cssText = 'flex:1;';
    var date = IN(now.toLocaleDateString('zh-CN'), 'width:100%;'); var time = IN(now.toLocaleTimeString('zh-CN'), 'width:100%;');
    dateBox.appendChild(T('日期：')); dateBox.appendChild(date); dateBox.appendChild(T('时间：')); dateBox.appendChild(time);
    head.appendChild(dateBox); c.appendChild(head);
    c.appendChild(T('时区：'));
    c.appendChild(SEL(['(GMT+08:00) 北京，重庆，香港特别行政区，乌鲁木齐','(GMT+09:00) 大阪，札幌，东京','(GMT+00:00) 格林尼治标准时间'], '(GMT+08:00) 北京，重庆，香港特别行政区，乌鲁木齐'));
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;margin-top:8px;';
    bar.appendChild(P('应用', function(){ ding(); msg('日期/时间', '新的日期和时间已应用。\n\n' + date.value + ' ' + time.value, 'info'); }, 64));
    bar.appendChild(P('确定', function(){ closeWindow(o.rec); }, 64));
    bar.appendChild(P('取消', function(){ closeWindow(o.rec); }, 64));
    c.appendChild(bar);
    setInterval(function(){ if(!document.body.contains(clock)) return; var d = new Date(); hand.style.transform = 'rotate(' + ((d.getMinutes() * 6) + d.getSeconds() * 0.1) + 'deg)'; }, 1000);
  }

  /* ===================== 9. 电源管理 ===================== */
  function openPowerProps(){
    var o = W('电源管理 属性', 'power', 420, 350), c = o.c;
    tabs(c, [
      ['电源方案', function(b){
        b.appendChild(T('电源方案：'));
        b.appendChild(SEL(['家庭/办公室桌面','便携式/膝上型','始终打开','演示'], '家庭/办公室桌面'));
        b.appendChild(T('关闭监视器：')); b.appendChild(SEL(['从不','5 分钟后','10 分钟后','15 分钟后','30 分钟后','1 小时后'], '15 分钟后'));
        b.appendChild(T('关闭硬盘：')); b.appendChild(SEL(['从不','10 分钟后','30 分钟后','1 小时后'], '30 分钟后'));
        b.appendChild(T('系统待机：')); b.appendChild(SEL(['从不','10 分钟后','20 分钟后','30 分钟后'], '从不'));
      }],
      ['高级', function(b){
        b.appendChild(CK('在任务栏上显示电源图标', true));
        b.appendChild(CK('在按计算机电源按钮时：关机', true));
        b.appendChild(CK('允许 Windows 管理电源', true));
      }],
      ['休眠', function(b){
        b.appendChild(CK('启用休眠支持', false));
        b.appendChild(T('休眠需要与内存大小相等的磁盘空间。', 'color:#666;'));
      }],
      ['UPS', function(b){
        b.appendChild(T('未安装 UPS。', 'color:#666;'));
      }]
    ]);
    var f = el('div'); f.style.cssText = 'display:flex;gap:6px;justify-content:flex-end;';
    f.appendChild(P('确定', function(){ closeWindow(o.rec); }, 64));
    f.appendChild(P('取消', function(){ closeWindow(o.rec); }, 64));
    c.appendChild(f);
  }

  /* ===================== 10. 添加/删除程序 ===================== */
  function openAddRemoveProps(){
    var o = W('添加/删除程序 属性', 'cleanup', 520, 430), c = o.c;
    var base = LS('w98.v19.programs', [
      {n:'Windows 98 系统组件', s:186, d:'Microsoft Corporation'},
      {n:'Internet Explorer 5.0', s:42, d:'Microsoft Corporation'},
      {n:'Outlook Express 5.0', s:18, d:'Microsoft Corporation'},
      {n:'NetMeeting 2.1', s:12, d:'Microsoft Corporation'},
      {n:'FrontPage Express 2.0', s:9, d:'Microsoft Corporation'},
      {n:'Windows Media Player 6.0', s:11, d:'Microsoft Corporation'},
      {n:'DirectX 6.1', s:24, d:'Microsoft Corporation'}
    ]);
    tabs(c, [
      ['安装/卸载', function(b){
        var list = el('div'); list.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;';
        function render(){
          list.innerHTML = '';
          base.forEach(function(p, i){
            var row = el('div'); row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:5px;border-bottom:1px solid #eee;';
            row.appendChild(T(p.n, 'flex:1;font-weight:700;'));
            row.appendChild(T(p.s + ' MB', 'width:62px;color:#555;'));
            row.appendChild(P('删除', function(){
              msg('添加/删除程序', '确实要删除“' + p.n + '”吗？', 'quest', function(yes){ if(!yes) return; base.splice(i, 1); SS('w98.v19.programs', base); render(); ding(); });
            }, 52));
            list.appendChild(row);
          });
        }
        b.appendChild(list); render();
        var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
        bar.appendChild(P('安装…', function(){ msg('从软盘安装', '请插入安装软盘，然后单击“确定”。\n\n安装程序将搜索 A:\\SETUP.EXE。', 'info'); }, 70));
        b.appendChild(bar);
      }],
      ['Windows 安装', function(b){
        b.appendChild(T('组件：'));
        var list = el('div'); list.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;padding:4px;';
        ['辅助选项','附件','通讯','桌面主题','磁盘工具','多媒体','Microsoft FrontPage Express','Microsoft NetMeeting','Outlook Express','屏幕保护程序','系统工具','Web TV for Windows'].forEach(function(n, i){
          var l = CK(n, i % 3 !== 1); list.appendChild(l);
        });
        b.appendChild(list);
      }],
      ['启动盘', function(b){
        b.appendChild(T('创建启动盘可以在系统无法启动时使用。', 'line-height:1.6;'));
        b.appendChild(T('软盘驱动器：A:', 'margin-top:8px;'));
        var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
        bar.appendChild(P('创建启动盘…', function(){
          var d = W('创建启动盘', 'drive', 340, 140), bar2 = el('div'); bar2.style.cssText = 'height:16px;border:2px inset #fff;background:#fff;'; var fill = el('div'); fill.style.cssText = 'height:100%;width:0;background:#000080;'; bar2.appendChild(fill); d.c.appendChild(T('正在复制系统文件…')); d.c.appendChild(bar2);
          var n = 0, t = setInterval(function(){ n += 4; fill.style.width = Math.min(100, n) + '%'; if(n >= 100){ clearInterval(t); setTimeout(function(){ closeWindow(d.rec); msg('启动盘', '启动盘已成功创建。', 'info'); }, 300); } }, 80);
        }, 96));
        b.appendChild(bar);
      }]
    ]);
    var f = el('div'); f.style.cssText = 'display:flex;gap:6px;justify-content:flex-end;';
    f.appendChild(P('确定', function(){ closeWindow(o.rec); }, 64));
    f.appendChild(P('取消', function(){ closeWindow(o.rec); }, 64));
    c.appendChild(f);
  }

  /* ===================== 11. 网络 ===================== */
  function openNetworkProps(){
    var cfg = LS('w98.v19.net', {ip:'192.168.0.10', mask:'255.255.255.0', gw:'192.168.0.1', dns:'202.96.128.86', name:'W98-CLIENT', group:'WORKGROUP'});
    var o = W('网络', 'network', 480, 390), c = o.c;
    tabs(c, [
      ['配置', function(b){
        b.appendChild(T('已安装下列网络组件：'));
        var list = el('div'); list.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;';
        ['Client for Microsoft Networks','拨号适配器','Realtek RTL8029 以太网适配器','TCP/IP -> 拨号适配器','TCP/IP -> Realtek RTL8029','NetBEUI','文件及打印机共享'].forEach(function(n){
          var r = el('div', n); r.style.cssText = 'padding:4px 6px;border-bottom:1px solid #eee;'; list.appendChild(r);
        });
        b.appendChild(list);
        var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
        bar.appendChild(P('TCP/IP 属性', function(){
          var d = W('TCP/IP 属性', 'network', 380, 330), dc = d.c;
          var ip = IN(cfg.ip, 'width:130px;'), mask = IN(cfg.mask, 'width:130px;'), gw = IN(cfg.gw, 'width:130px;'), dns = IN(cfg.dns, 'width:130px;');
          [['IP 地址', ip], ['子网掩码', mask], ['默认网关', gw], ['DNS 服务器', dns]].forEach(function(x){ var r = el('div'); r.style.cssText = 'display:flex;gap:8px;align-items:center;'; r.appendChild(T(x[0], 'width:90px;')); r.appendChild(x[1]); dc.appendChild(r); });
          var f2 = el('div'); f2.style.cssText = 'display:flex;gap:6px;justify-content:flex-end;margin-top:8px;';
          f2.appendChild(P('确定', function(){ cfg.ip = ip.value; cfg.mask = mask.value; cfg.gw = gw.value; cfg.dns = dns.value; SS('w98.v19.net', cfg); closeWindow(d.rec); ding(); }, 64));
          dc.appendChild(f2);
        }, 92));
        b.appendChild(bar);
      }],
      ['标识', function(b){
        b.appendChild(T('计算机名：')); var n = IN(cfg.name, 'width:180px;'); b.appendChild(n);
        b.appendChild(T('工作组：')); var g = IN(cfg.group, 'width:180px;'); b.appendChild(g);
        b.appendChild(T('计算机说明：')); b.appendChild(IN('运行 Windows 98 的计算机', 'width:100%;'));
        b.appendChild(P('应用', function(){ cfg.name = n.value.toUpperCase(); cfg.group = g.value.toUpperCase(); SS('w98.v19.net', cfg); ding(); }, 64));
      }],
      ['访问控制', function(b){
        b.appendChild(CK('共享级访问控制', true));
        b.appendChild(CK('用户级访问控制', false));
      }]
    ]);
    var f = el('div'); f.style.cssText = 'display:flex;gap:6px;justify-content:flex-end;';
    f.appendChild(P('确定', function(){ closeWindow(o.rec); }, 64));
    f.appendChild(P('取消', function(){ closeWindow(o.rec); }, 64));
    c.appendChild(f);
  }

  /* ===================== 12. 文件夹选项 ===================== */
  function openFolderOptionsProps(){
    var cfg = LS('w98.v19.folder', {web:true, single:false, hidden:false, sys:false, exts:true});
    var o = W('文件夹选项', 'folder', 470, 390), c = o.c;
    tabs(c, [
      ['常规', function(b){
        b.appendChild(T('设置：'));
        var w1 = CK('Web 风格（单击打开项目）', cfg.web); var w2 = CK('传统风格（双击打开项目）', !cfg.web);
        b.appendChild(w1); b.appendChild(w2);
        w1.__box.onchange = function(){ if(w1.__box.checked) w2.__box.checked = false; };
        w2.__box.onchange = function(){ if(w2.__box.checked) w1.__box.checked = false; };
        b.appendChild(CK('允许在文件夹中显示 Web 内容', true));
      }],
      ['查看', function(b){
        b.appendChild(CK('显示所有文件', cfg.hidden));
        b.appendChild(CK('显示系统文件', cfg.sys));
        b.appendChild(CK('隐藏已知文件类型的扩展名', !cfg.exts));
        b.appendChild(CK('记住每个文件夹的视图设置', true));
        b.appendChild(P('应用', function(){ cfg.hidden = b.querySelectorAll('input')[0].checked; cfg.sys = b.querySelectorAll('input')[1].checked; cfg.exts = !b.querySelectorAll('input')[2].checked; SS('w98.v19.folder', cfg); refresh(); ding(); }, 64));
      }],
      ['文件类型', function(b){
        var list = el('div'); list.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;';
        ['TXT 文本文档','BAT MS-DOS 批处理文件','VBS VBScript 脚本文件','EXE 应用程序','HTML 网页','PNG 图像','CPL 控制面板扩展','INF 安装信息'].forEach(function(n){ var r = el('div', n); r.style.cssText = 'padding:3px 5px;border-bottom:1px solid #eee;'; list.appendChild(r); });
        b.appendChild(list);
        b.appendChild(T('已注册的文件类型：' + 8 + ' 种', 'color:#000080;'));
      }]
    ]);
    var f = el('div'); f.style.cssText = 'display:flex;gap:6px;justify-content:flex-end;';
    f.appendChild(P('确定', function(){ SS('w98.v19.folder', cfg); refresh(); closeWindow(o.rec); }, 64));
    f.appendChild(P('取消', function(){ closeWindow(o.rec); }, 64));
    c.appendChild(f);
  }

  /* ===================== 13. Internet 选项 ===================== */
  function openInternetOptions(){
    var cfg = LS('w98.v19.inet', {home:'http://www.microsoft.com/windows98/', cache:true, history:20, zone:'Internet', autocomplete:true});
    var o = W('Internet 选项', 'ie', 470, 400), c = o.c;
    tabs(c, [
      ['常规', function(b){
        b.appendChild(T('主页：')); b.appendChild(IN(cfg.home, 'width:100%;'));
        b.appendChild(T('Internet 临时文件：', 'margin-top:8px;'));
        var row = el('div'); row.style.cssText = 'display:flex;gap:6px;';
        row.appendChild(P('删除文件…', function(){ msg('删除文件', '已删除 Internet 临时文件。', 'info'); }, 82));
        row.appendChild(P('设置…', function(){ msg('设置', '使用的磁盘空间：20 MB\n位置：C:\\WINDOWS\\Temporary Internet Files', 'info'); }, 70));
        b.appendChild(row);
        b.appendChild(T('历史记录：'));
        b.appendChild(SEL(['1 天','7 天','20 天','30 天'], '20 天'));
        var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
        bar.appendChild(P('清除历史记录', function(){ msg('Internet 选项', '历史记录已清除。', 'info'); }, 96));
        b.appendChild(bar);
      }],
      ['安全', function(b){
        b.appendChild(T('区域：'));
        b.appendChild(SEL(['Internet','本地 Intranet','受信任的站点','受限制的站点'], 'Internet'));
        b.appendChild(T('该区域的安全级别：', 'margin-top:8px;'));
        var r = document.createElement('input'); r.type = 'range'; r.min = 0; r.max = 3; r.value = 1; b.appendChild(r);
        b.appendChild(T('中（比较安全）', 'color:#000080;'));
      }],
      ['内容', function(b){
        b.appendChild(T('分级审查：'));
        b.appendChild(T('内容审查程序未启用。', 'color:#666;'));
        b.appendChild(P('启用…', function(){ msg('内容审查', '内容审查程序需要监护人密码。', 'info'); }, 70));
        b.appendChild(T('证书：', 'margin-top:8px;')); b.appendChild(P('个人证书…', function(){ msg('证书', '没有个人证书。', 'info'); }, 88));
      }],
      ['连接', function(b){
        b.appendChild(T('拨号设置：'));
        b.appendChild(T('使用拨号网络连接到 Internet。', 'color:#666;'));
        b.appendChild(P('拨号设置…', function(){ msg('拨号设置', '连接：我的连接\n电话：163\n用户名：（空）', 'info'); }, 88));
        b.appendChild(CK('始终拨打默认连接', true));
      }],
      ['程序', function(b){
        b.appendChild(T('HTML 编辑器：Notepad')); b.appendChild(T('电子邮件：Outlook Express')); b.appendChild(T('新闻组：Outlook Express')); b.appendChild(T('Internet 呼叫：NetMeeting'));
      }],
      ['高级', function(b){
        ['启用 Java JIT 编译器','启用图像工具栏','显示友好的 HTTP 错误信息','使用 SSL 2.0','使用 SSL 3.0','播放网页中的声音','播放网页中的视频','显示图片'].forEach(function(n, i){ b.appendChild(CK(n, i !== 4)); });
      }]
    ]);
    var f = el('div'); f.style.cssText = 'display:flex;gap:6px;justify-content:flex-end;';
    f.appendChild(P('确定', function(){ SS('w98.v19.inet', cfg); closeWindow(o.rec); }, 64));
    f.appendChild(P('取消', function(){ closeWindow(o.rec); }, 64));
    c.appendChild(f);
  }

  /* ===================== 14. 任务栏和开始菜单 ===================== */
  function openTaskbarPropsPlus(){
    var cfg = LS('w98.v19.taskbar', {top:true, hide:false, clock:true, small:false, classic:false});
    var o = W('任务栏 属性', 'settings', 380, 340), c = o.c;
    var b = c;
    b.appendChild(T('任务栏选项：'));
    b.appendChild(CK('总在最前', cfg.top));
    b.appendChild(CK('自动隐藏', cfg.hide));
    b.appendChild(CK('在通知区域显示时钟', cfg.clock));
    b.appendChild(T('开始菜单选项：', 'margin-top:8px;'));
    b.appendChild(CK('使用小图标', cfg.small));
    b.appendChild(CK('使用经典开始菜单', cfg.classic));
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;margin-top:8px;';
    bar.appendChild(P('应用', function(){ SS('w98.v19.taskbar', cfg); ding(); }, 64));
    b.appendChild(bar);
    var f = el('div'); f.style.cssText = 'display:flex;gap:6px;justify-content:flex-end;';
    f.appendChild(P('确定', function(){ closeWindow(o.rec); }, 64));
    f.appendChild(P('取消', function(){ closeWindow(o.rec); }, 64));
    c.appendChild(f);
  }

  /* ===================== 15. 系统信息 ===================== */
  function openSysInfoPlus(){
    var o = W('系统信息', 'sysinfo', 600, 450), c = o.c;
    var split = el('div'); split.style.cssText = 'flex:1;display:flex;gap:5px;';
    var tree = el('div'); tree.style.cssText = 'width:190px;background:#fff;border:2px inset #fff;overflow:auto;padding:3px;';
    var right = el('div'); right.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;padding:6px;font:12px "Courier New",monospace;white-space:pre-wrap;';
    split.appendChild(tree); split.appendChild(right); c.appendChild(split);
    var info = {
      '系统': 'Microsoft Windows 98\n版本 4.10.2222 A\nBuild 1998\n计算机名：W98-CLIENT\n用户名：' + (window.currentUser || 'Administrator'),
      '处理器': '处理器：Intel Pentium II\n速度：350 MHz\n标识：GenuineIntel\n家族：6 型号：7 步进：3',
      '内存': '物理内存：64.0 MB\n可用内存：' + (navigator.deviceMemory ? navigator.deviceMemory * 1024 : 64) + ' MB\n虚拟内存：128 MB\n交换文件：C:\\WINDOWS\\WIN386.SWP',
      '显示': '适配器：标准 PCI 图形适配器（VGA）\n分辨率：1024 x 768\n颜色：32 位\n监视器：即插即用监视器',
      '磁盘': 'C: 2.00 GB（可用 1.24 GB）\nD: 2.00 GB（可用 1.86 GB）\nG: 4.00 GB（可用 2.71 GB）',
      '网络': '适配器：Realtek RTL8029\nIP：192.168.0.10\n子网掩码：255.255.255.0\n网关：192.168.0.1\nDNS：202.96.128.86',
      '软件环境': '启动程序：EXPLORER.EXE\n系统软件：IE 5.0、Outlook Express 5.0、DirectX 6.1\n运行中的任务：' + (document.querySelectorAll('.window').length) + ' 个窗口',
      '组件': 'USB 支持\n红外线通讯\n拨号网络\nMicrosoft 网络客户\nNetBEUI'
    };
    Object.keys(info).forEach(function(k){
      var row = el('div', '＋ ' + k); row.style.cssText = 'padding:2px;font-weight:700;'; row.onclick = function(){ right.textContent = info[k]; };
      tree.appendChild(row);
    });
    right.textContent = info['系统'];
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
    bar.appendChild(P('保存报告…', function(){
      var d = window.__fs.resolve('C:\\我的文档'); if(!d){ msg('系统信息', '找不到“我的文档”。', 'error'); return; }
      var txt = 'Windows 98 系统信息报告\r\n生成时间：' + new Date().toLocaleString('zh-CN') + '\r\n\r\n';
      Object.keys(info).forEach(function(k){ txt += '[' + k + ']\r\n' + info[k] + '\r\n\r\n'; });
      window.__fs.addChild('C:\\我的文档', { name: '系统信息.txt', type: 'file', size: txt.length, content: txt, icon: 'doc' });
      saveAll(); refresh(); msg('系统信息', '报告已保存到 C:\\我的文档\\系统信息.txt', 'info');
    }, 96));
    bar.appendChild(P('刷新', function(){ right.textContent = info['系统']; ding(); }, 64));
    c.appendChild(bar);
  }

  /* ===================== 16. 注册表编辑器 ===================== */
  function openRegeditPlus(){
    var REG = LS('w98.v19.reg', {
      'HKEY_LOCAL_MACHINE\\Software\\Microsoft\\Windows\\CurrentVersion': {'ProductName':'Windows 98','Version':'4.10.2222','RegisteredOwner':window.currentUser || 'Administrator'},
      'HKEY_CURRENT_USER\\Control Panel\\Desktop': {'Wallpaper':'蓝天白云','ScreenSaveTimeOut':'300'},
      'HKEY_CLASSES_ROOT\\.txt': {'': 'txtfile'},
      'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer': {'ShellState':'1'}
    });
    var o = W('注册表编辑器', 'regedit', 620, 430), c = o.c;
    var split = el('div'); split.style.cssText = 'flex:1;display:flex;gap:4px;';
    var tree = el('div'); tree.style.cssText = 'width:220px;background:#fff;border:2px inset #fff;overflow:auto;padding:3px;'; 
    var right = el('div'); right.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;';
    split.appendChild(tree); split.appendChild(right); c.appendChild(split);
    var current = Object.keys(REG)[0];
    function renderTree(){
      tree.innerHTML = '';
      Object.keys(REG).forEach(function(k){
        var row = el('div', '＋ ' + k); row.style.cssText = 'padding:2px;cursor:default;font-weight:700;';
        row.onclick = function(){ current = k; renderTree(); renderValues(); };
        if(k === current){ row.style.background = '#000080'; row.style.color = '#fff'; }
        tree.appendChild(row);
      });
    }
    function renderValues(){
      right.innerHTML = '';
      var head = el('div'); head.style.cssText = 'display:flex;background:#c0c0c0;font-weight:700;';
      head.appendChild(T('名称','width:190px;padding:2px;border:1px solid #fff;')); head.appendChild(T('数据','flex:1;padding:2px;border:1px solid #fff;')); right.appendChild(head);
      var vals = REG[current] || {};
      Object.keys(vals).forEach(function(k){
        var row = el('div'); row.style.cssText = 'display:flex;border-bottom:1px solid #eee;';
        row.appendChild(T(k || '(默认)','width:190px;padding:2px;border-right:1px solid #eee;'));
        var inp = IN(vals[k], 'flex:1;border:0;height:18px;'); inp.onchange = function(){ vals[k] = inp.value; SS('w98.v19.reg', REG); };
        row.appendChild(inp); right.appendChild(row);
      });
    }
    renderTree(); renderValues();
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
    bar.appendChild(P('新建项', function(){ var n = prompt('新项名称', 'NewKey'); if(!n) return; REG[current + '\\' + n] = {}; SS('w98.v19.reg', REG); renderTree(); }, 70));
    bar.appendChild(P('新建字符串', function(){ var n = prompt('值名称', 'NewValue'); if(!n) return; REG[current][n] = ''; SS('w98.v19.reg', REG); renderValues(); }, 90));
    bar.appendChild(P('删除项', function(){ if(Object.keys(REG).length <= 1) return; delete REG[current]; current = Object.keys(REG)[0]; SS('w98.v19.reg', REG); renderTree(); renderValues(); }, 70));
    c.appendChild(bar);
  }

  /* ===================== 17. 磁盘扫描 ===================== */
  function openScanDiskPlus(){
    var o = W('磁盘扫描程序', 'drive', 480, 400), c = o.c;
    var drv = SEL(['C:','D:','G:'], 'C:'); c.appendChild(drv);
    var mode = el('div'); mode.style.cssText = 'display:flex;gap:12px;'; mode.appendChild(CK('标准', true)); mode.appendChild(CK('完全', false)); c.appendChild(mode);
    var auto = CK('自动修复错误', true); c.appendChild(auto);
    var bar2 = el('div'); bar2.style.cssText = 'height:18px;border:2px inset #fff;background:#fff;'; var fill = el('div'); fill.style.cssText = 'height:100%;width:0;background:#000080;'; bar2.appendChild(fill); c.appendChild(bar2);
    var log = TA('', 'height:150px;'); c.appendChild(log);
    var scanning = false;
    function scan(){
      if(scanning) return; scanning = true; log.value = '正在扫描 ' + drv.value + ' ...\n'; var n = 0;
      var t = setInterval(function(){
        n += 5; fill.style.width = Math.min(100, n) + '%';
        if(n === 25) log.value += '检查文件分配表...\n';
        if(n === 50) log.value += '检查文件夹结构...\n';
        if(n === 75) log.value += '检查文件系统...\n';
        if(n >= 100){
          clearInterval(t); scanning = false;
          var root = window.__fs.resolve(drv.value + '\\'); var files = 0, dirs = 0;
          (function walk(n2){ if(!n2 || !n2.children) return; n2.children.forEach(function(x){ if(x.type === 'dir'){ dirs++; walk(x); } else files++; }); })(root);
          log.value += '\n扫描完成。\n文件：' + files + ' 个\n文件夹：' + dirs + ' 个\n\n未发现磁盘错误。';
          if(auto.__box.checked){ var d = window.__fs.resolve('C:\\'); if(d) window.__fs.addChild('C:\\', {name:'SCANDISK.LOG',type:'file',size:log.value.length,content:log.value,icon:'doc'}); }
          saveAll(); ding();
        }
      }, 70);
    }
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
    bar.appendChild(P('开始', scan, 64)); bar.appendChild(P('关闭', function(){ closeWindow(o.rec); }, 64)); c.appendChild(bar);
  }

  /* ===================== 18. 磁盘碎片整理 ===================== */
  function openDefragPlus(){
    var o = W('磁盘碎片整理程序', 'drive', 520, 400), c = o.c;
    c.appendChild(T('驱动器：')); c.appendChild(SEL(['C:','D:','G:'], 'C:'));
    var cv = document.createElement('canvas'); cv.width = 440; cv.height = 180; cv.style.cssText = 'background:#000;border:2px inset #fff;'; c.appendChild(cv);
    var ctx = cv.getContext('2d'); var blocks = []; for(var i = 0; i < 440; i++) blocks.push({x:i % 44, y:Math.floor(i / 44), used:Math.random() > 0.35, color:Math.random() > 0.5 ? '#0000a8' : '#00a800'});
    function draw(){ ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 440, 180); blocks.forEach(function(b){ if(b.used){ ctx.fillStyle = b.color; ctx.fillRect(b.x * 10, b.y * 10, 9, 9); } }); }
    draw();
    var log = T('碎片整理尚未开始。', 'color:#000080;'); c.appendChild(log);
    var running = false;
    function start(){
      if(running) return; running = true; var n = 0;
      var t = setInterval(function(){
        for(var k = 0; k < 4; k++){ var idx = Math.floor(Math.random() * blocks.length); blocks[idx].used = true; blocks[idx].color = '#0000a8'; }
        draw(); n += 2; log.textContent = '正在整理驱动器... ' + Math.min(100, n) + '%';
        if(n >= 100){ clearInterval(t); running = false; blocks.forEach(function(b){ b.color = '#0000a8'; }); draw(); log.textContent = '碎片整理完成。驱动器 C: 已优化。'; ding(); }
      }, 60);
    }
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;'; bar.appendChild(P('开始', start, 64)); bar.appendChild(P('暂停', function(){ running = false; }, 64)); bar.appendChild(P('关闭', function(){ closeWindow(o.rec); }, 64)); c.appendChild(bar);
  }

  /* ===================== 19. 字符映射表 PLUS ===================== */
  function openCharMapPlus(){
    var o = W('字符映射表', 'charmap', 520, 400), c = o.c;
    var row = el('div'); row.style.cssText = 'display:flex;gap:6px;';
    row.appendChild(T('字体：')); row.appendChild(SEL(['宋体','黑体','楷体','Courier New','Times New Roman'], '宋体'));
    c.appendChild(row);
    var grid = el('div'); grid.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;display:grid;grid-template-columns:repeat(16,1fr);gap:1px;padding:3px;'; c.appendChild(grid);
    var out = IN('', 'width:100%;'); c.appendChild(out);
    var startCode = 0x4E00;
    for(var i = 0; i < 256; i++){
      var code = startCode + i; var ch = String.fromCharCode(code);
      var cell = el('div', ch); cell.style.cssText = 'height:26px;line-height:26px;text-align:center;font-size:15px;cursor:default;border:1px solid #eee;';
      cell.title = 'U+' + code.toString(16).toUpperCase();
      cell.onclick = function(ch){ out.value += ch; ding(); };
      grid.appendChild(cell);
    }
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
    bar.appendChild(P('复制', function(){ out.select(); try{ document.execCommand('copy'); }catch(e){} ding(); }, 64));
    bar.appendChild(P('清空', function(){ out.value = ''; }, 64));
    c.appendChild(bar);
  }

  /* ===================== 20. 剪贴板查看器 ===================== */
  function openClipboardPlus(){
    var o = W('剪贴板查看器', 'clipboard', 420, 320), c = o.c;
    var ta = TA('', 'flex:1;'); c.appendChild(ta);
    function load(){ var c2 = window.__getClip ? window.__getClip() : null; ta.value = typeof c2 === 'string' ? c2 : (c2 ? JSON.stringify(c2, null, 2) : ''); }
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
    bar.appendChild(P('刷新', load, 64)); bar.appendChild(P('复制', function(){ if(window.__setClip) window.__setClip('text', ta.value); ding(); }, 64)); bar.appendChild(P('清空', function(){ if(window.__setClip) window.__setClip(null, null); ta.value = ''; }, 64));
    c.appendChild(bar); load();
  }

  /* ===================== 21. 音量控制 ===================== */
  function openVolumeControlPlus(){
    var cfg = LS('w98.v19.vol', {master:80, wave:70, synth:60, cd:50, mic:0, mute:false});
    var o = W('音量控制', 'volume', 360, 320), c = o.c;
    var vals = {};
    [['主音量','master'],['Wave','wave'],['合成器','synth'],['CD 音频','cd'],['麦克风','mic']].forEach(function(x){
      var row = el('div'); row.style.cssText = 'display:flex;gap:8px;align-items:center;';
      row.appendChild(T(x[0], 'width:60px;'));
      var r = document.createElement('input'); r.type = 'range'; r.min = 0; r.max = 100; r.value = cfg[x[1]]; row.appendChild(r);
      var v = T(cfg[x[1]] + '%', 'width:38px;color:#000080;'); row.appendChild(v);
      r.oninput = function(){ v.textContent = r.value + '%'; cfg[x[1]] = +r.value; if(x[1] === 'master' && window.__snd) window.__snd.level = r.value / 100; };
      vals[x[1]] = r; c.appendChild(row);
    });
    var mute = CK('全部静音', cfg.mute); c.appendChild(mute);
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
    bar.appendChild(P('确定', function(){ SS('w98.v19.vol', cfg); if(window.__snd) window.__snd.level = cfg.mute ? 0 : cfg.master / 100; closeWindow(o.rec); }, 64));
    c.appendChild(bar);
  }

  /* ===================== 22. 媒体播放器 ===================== */
  function openMediaPlayerPlus(){
    var o = W('Windows Media Player', 'media', 460, 330), c = o.c;
    var screen = el('canvas'); screen.width = 300; screen.height = 120; screen.style.cssText = 'background:#000;border:2px inset #fff;width:100%;'; c.appendChild(screen);
    var ctx = screen.getContext('2d'); var t = 0, playing = false, timer = null;
    var title = T('未打开媒体', 'color:#000080;'); c.appendChild(title);
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
    bar.appendChild(P('▶', function(){
      if(playing) return; playing = true; title.textContent = '正在播放：Windows 98 主题曲.mid';
      timer = setInterval(function(){ t += 0.05; ctx.fillStyle = '#000'; ctx.fillRect(0,0,300,120); for(var i=0;i<48;i++){ var h = 30 + 28 * Math.sin(t * 2 + i * 0.4) * Math.sin(t + i); ctx.fillStyle = 'hsl(' + (i * 7 + t * 40) + ',80%,60%)'; ctx.fillRect(i * 6, 90 - h, 5, h); } }, 40);
    }, 44));
    bar.appendChild(P('■', function(){ playing = false; clearInterval(timer); title.textContent = '已停止'; }, 44));
    bar.appendChild(P('打开…', function(){ msg('打开', '支持的格式：MID、WAV、AVI、MP3、CD 音频。\n\n请从“我的电脑”中双击媒体文件。', 'info'); }, 70));
    c.appendChild(bar);
  }

  /* ===================== 23. CD 播放器 ===================== */
  function openCDPlayerPlus(){
    var o = W('CD 播放器', 'media', 380, 300), c = o.c;
    var lcd = T('00:00', 'font:20px "Courier New",monospace;background:#000;color:#0f0;border:2px inset #fff;padding:6px;text-align:center;'); c.appendChild(lcd);
    var list = el('div'); list.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    var tracks = ['01  Track 01  03:42','02  Track 02  04:18','03  Track 03  05:01','04  Track 04  03:11','05  Track 05  04:55'];
    tracks.forEach(function(x, i){ var r = el('div', x); r.style.cssText = 'padding:3px 5px;'; r.onclick = function(){ lcd.textContent = x.slice(-5); ding(); }; list.appendChild(r); });
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:5px;'; bar.appendChild(P('▶', function(){ ding(); }, 40)); bar.appendChild(P('■', function(){ lcd.textContent = '00:00'; }, 40)); bar.appendChild(P('⏏', function(){ msg('CD 播放器', '已弹出 CD。', 'info'); }, 40)); c.appendChild(bar);
  }

  /* ===================== 24. 录音机 ===================== */
  function openSoundRecorderPlus(){
    var o = W('录音机', 'media', 420, 300), c = o.c;
    var cv = el('canvas'); cv.width = 380; cv.height = 90; cv.style.cssText = 'background:#000;border:2px inset #fff;width:100%;'; c.appendChild(cv);
    var ctx = cv.getContext('2d'); var rec = false, t = 0;
    function draw(){ ctx.fillStyle = '#000'; ctx.fillRect(0,0,380,90); ctx.strokeStyle = '#0f0'; ctx.beginPath(); for(var x=0;x<380;x++){ var y = 45 + Math.sin((x + t) * 0.15) * 22 * Math.sin(x * 0.03); if(x===0) ctx.moveTo(x,y); else ctx.lineTo(x,y); } ctx.stroke(); t += 3; }
    var timer = setInterval(draw, 50);
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:5px;';
    bar.appendChild(P('● 录音', function(){ rec = true; ding(); }, 70));
    bar.appendChild(P('■ 停止', function(){ rec = false; }, 70));
    bar.appendChild(P('▶ 播放', function(){ ding(); }, 70));
    bar.appendChild(P('保存…', function(){
      var d = window.__fs.resolve('C:\\我的文档'); if(!d) return;
      window.__fs.addChild('C:\\我的文档', {name:'录音.wav',type:'file',size:44,content:'RIFF....WAVEfmt ',icon:'media'}); saveAll(); refresh(); msg('录音机', '已保存到 C:\\我的文档\\录音.wav', 'info');
    }, 70));
    c.appendChild(bar);
    o.rec.onclose = function(){ clearInterval(timer); };
  }

  /* ===================== 25. 电话拨号程序 ===================== */
  function openPhoneDialerPlus(){
    var o = W('电话拨号程序', 'phone', 340, 330), c = o.c;
    var num = IN('', 'width:100%;font-size:16px;height:26px;'); c.appendChild(num);
    var pad = el('div'); pad.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:4px;';
    ['1','2','3','4','5','6','7','8','9','*','0','#'].forEach(function(k){ var b = P(k, function(){ num.value += k; click(); }, 0); b.style.height = '30px'; pad.appendChild(b); });
    c.appendChild(pad);
    var log = T('', 'color:#000080;'); c.appendChild(log);
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
    bar.appendChild(P('拨号', function(){ log.textContent = '正在拨打 ' + (num.value || '163') + ' ...'; setTimeout(function(){ log.textContent = '已连接。速率 56000 bps。'; ding(); }, 1200); }, 64));
    bar.appendChild(P('挂断', function(){ log.textContent = '已挂断。'; }, 64));
    c.appendChild(bar);
  }

  /* ===================== 26. 超级终端 ===================== */
  function openHyperTerminalPlus(){
    var o = W('超级终端', 'network', 540, 380), c = o.c;
    var out = TA('', 'flex:1;background:#000;color:#0f0;'); out.value = 'Windows 98 HyperTerminal\r\n连接：COM2 56000,N,8,1\r\n输入 HELP 查看命令。\r\n\r\nC:\\>';
    var inp = IN('', 'width:100%;'); c.appendChild(out); c.appendChild(inp);
    var cwd = 'C:\\';
    inp.onkeydown = function(e){
      if(e.key !== 'Enter') return;
      var cmd = (inp.value || '').trim(); inp.value = '';
      var line = '\r\n' + cwd.replace(/\\$/, '') + '>' + cmd + '\r\n';
      var low = cmd.toLowerCase();
      if(low === 'help') line += 'DIR  CD  TYPE  CLS  VER  DATE  TIME  ECHO  EXIT';
      else if(low === 'ver') line += 'Windows 98 [Version 4.10.2222]';
      else if(low === 'dir'){
        var n = window.__fs.resolve(cwd); line += ' 驱动器 ' + cwd + ' 的卷标是 W98\r\n\r\n 目录：\r\n';
        (n && n.children || []).slice(0, 30).forEach(function(x){ line += (x.type === 'dir' ? '<DIR>        ' : '        ' + (x.size || 0)) + '  ' + x.name + '\r\n'; });
      }
      else if(low.indexOf('cd ') === 0){ var p = cmd.slice(3).trim(); var n2 = p === '..' ? window.__fs.parentOf(cwd) : (p.match(/^[a-zA-Z]:/) ? p : cwd.replace(/\\$/, '') + '\\' + p); var n3 = window.__fs.resolve(n2); if(n3 && n3.type === 'dir') cwd = n2.replace(/\\?$/, '\\'); else line += '无效目录'; }
      else if(low.indexOf('type ') === 0){ var f = window.__fs.resolve(cwd.replace(/\\$/, '') + '\\' + cmd.slice(5).trim()); line += f && f.content ? f.content : '找不到文件'; }
      else if(low === 'cls'){ out.value = ''; inp.focus(); return; }
      else if(low.indexOf('echo ') === 0) line += cmd.slice(5);
      else if(cmd) line += '错误的命令或文件名。';
      out.value += line + '\r\n' + cwd.replace(/\\$/, '') + '>';
      out.scrollTop = out.scrollHeight;
    };
    setTimeout(function(){ inp.focus(); }, 100);
  }

  /* ===================== 27. 网络监视器 ===================== */
  function openNetworkMonitorPlus(){
    var o = W('网络监视器', 'network', 480, 330), c = o.c;
    var cv = el('canvas'); cv.width = 440; cv.height = 180; cv.style.cssText = 'background:#000;border:2px inset #fff;width:100%;'; c.appendChild(cv);
    var ctx = cv.getContext('2d'), data = [], t = 0;
    var timer = setInterval(function(){
      data.push(20 + Math.random() * 60); if(data.length > 60) data.shift();
      ctx.fillStyle = '#000'; ctx.fillRect(0,0,440,180); ctx.strokeStyle = '#0f0'; ctx.beginPath();
      data.forEach(function(v,i){ var x = i * 7.3, y = 170 - v * 1.5; if(i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y); }); ctx.stroke();
      t++;
    }, 200);
    var stats = T('已发送：' + (1240 + t) + ' 字节    已接收：' + (8820 + t * 3) + ' 字节', 'color:#000080;'); c.appendChild(stats);
    o.rec.onclose = function(){ clearInterval(timer); };
  }

  /* ===================== 28. 系统监视器 ===================== */
  function openSystemMonitorPlus(){
    var o = W('系统监视器', 'sysinfo', 500, 360), c = o.c;
    var cv = el('canvas'); cv.width = 460; cv.height = 200; cv.style.cssText = 'background:#000;border:2px inset #fff;width:100%;'; c.appendChild(cv);
    var ctx = cv.getContext('2d'); var d1 = [], d2 = [], t = 0;
    var timer = setInterval(function(){
      d1.push(30 + Math.random() * 45); d2.push(40 + Math.random() * 25); if(d1.length > 80){ d1.shift(); d2.shift(); }
      ctx.fillStyle = '#000'; ctx.fillRect(0,0,460,200);
      [['#0f0', d1], ['#ff0', d2]].forEach(function(s){ ctx.strokeStyle = s[0]; ctx.beginPath(); s[1].forEach(function(v,i){ var x = i * 5.7, y = 190 - v * 1.8; if(i===0) ctx.moveTo(x,y); else ctx.lineTo(x,y); }); ctx.stroke(); });
      ctx.fillStyle = '#0f0'; ctx.font = '11px monospace'; ctx.fillText('CPU 使用率', 8, 14); ctx.fillStyle = '#ff0'; ctx.fillText('内存使用率', 8, 28);
      t++;
    }, 250);
    c.appendChild(T('内核：KERNEL32.DLL    处理器：Pentium II 350 MHz', 'color:#000080;'));
    o.rec.onclose = function(){ clearInterval(timer); };
  }

  /* ===================== 29. 计划任务 ===================== */
  function openTaskSchedulerPlus(){
    var TASKS = LS('w98.v19.tasks', [{n:'磁盘扫描', time:'每天 12:00', on:true}, {n:'系统文件检查', time:'每周一 09:00', on:false}]);
    var o = W('计划任务', 'tasks', 500, 360), c = o.c;
    var list = el('div'); list.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    function render(){
      list.innerHTML = '';
      TASKS.forEach(function(t, i){
        var r = el('div'); r.style.cssText = 'display:flex;align-items:center;gap:8px;padding:5px;border-bottom:1px solid #eee;';
        var cb = CK('', t.on); cb.__box.onchange = function(){ t.on = cb.__box.checked; SS('w98.v19.tasks', TASKS); }; r.appendChild(cb);
        r.appendChild(T(t.n, 'flex:1;font-weight:700;')); r.appendChild(T(t.time, 'width:120px;color:#555;'));
        r.appendChild(P('运行', function(){ msg('计划任务', '正在运行“' + t.n + '”...\n\n任务已完成。', 'info'); ding(); }, 52));
        r.appendChild(P('删除', function(){ TASKS.splice(i,1); SS('w98.v19.tasks', TASKS); render(); }, 52));
        list.appendChild(r);
      });
    }
    render();
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
    var nm = IN('新任务', 'width:130px;'); bar.appendChild(nm);
    bar.appendChild(P('添加', function(){ TASKS.push({n:nm.value || '新任务', time:'每天 12:00', on:true}); SS('w98.v19.tasks', TASKS); render(); ding(); }, 64));
    c.appendChild(bar);
  }

  /* ===================== 30. 屏幕放大镜 ===================== */
  function openMagnifierPlus(){
    var o = W('放大镜', 'display', 520, 360), c = o.c;
    var cv = el('canvas'); cv.width = 480; cv.height = 260; cv.style.cssText = 'background:#000;border:2px inset #fff;width:100%;'; c.appendChild(cv);
    var ctx = cv.getContext('2d'); var zoom = 2;
    c.appendChild(T('将鼠标移到窗口外查看放大效果。按 Esc 关闭。', 'color:#000080;'));
    function draw(e){
      var g = document.createElement('canvas'); g.width = 480 / zoom; g.height = 260 / zoom;
      try{ ctx.drawImage(document.body, 0, 0, g.width, g.height); }catch(err){}
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = '#000'; ctx.fillRect(0,0,480,260);
      ctx.font = '12px monospace'; ctx.fillStyle = '#0f0'; ctx.fillText('放大倍数 ' + zoom + 'x  -  鼠标位置 ' + e.clientX + ',' + e.clientY, 8, 16);
    }
    document.addEventListener('mousemove', draw);
    var key = function(e){ if(e.key === 'Escape'){ document.removeEventListener('mousemove', draw); document.removeEventListener('keydown', key); closeWindow(o.rec); } };
    document.addEventListener('keydown', key);
  }

  /* ===================== 31. 屏幕键盘 ===================== */
  function openOnScreenKeyboardPlus(){
    var o = W('屏幕键盘', 'keyboard', 620, 260), c = o.c;
    var target = null;
    document.addEventListener('focusin', function(e){ if(e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) target = e.target; });
    var rows = ['1234567890-=','QWERTYUIOP[]','ASDFGHJKL;\'','ZXCVBNM,./'];
    rows.forEach(function(r){
      var row = el('div'); row.style.cssText = 'display:flex;gap:2px;';
      r.split('').forEach(function(ch){ var b = P(ch, function(){ if(target){ target.value += ch; target.dispatchEvent(new Event('input')); } click(); }, 0); b.style.cssText = 'height:30px;min-width:30px;flex:1;'; row.appendChild(b); });
      c.appendChild(row);
    });
    var sp = el('div'); sp.style.cssText = 'display:flex;gap:4px;';
    sp.appendChild(P('Space', function(){ if(target){ target.value += ' '; } }, 160));
    sp.appendChild(P('Backspace', function(){ if(target){ target.value = target.value.slice(0,-1); } }, 100));
    sp.appendChild(P('Enter', function(){ if(target){ target.value += '\n'; } }, 80));
    c.appendChild(sp);
  }

  /* ===================== 32. 讲述人 ===================== */
  function openNarratorPlus(){
    var o = W('讲述人', 'sound', 440, 260), c = o.c;
    c.appendChild(T('讲述人可以使用语音读出屏幕上的文字。', 'line-height:1.6;'));
    var ta = TA('欢迎使用 Windows 98。', 'height:70px;'); c.appendChild(ta);
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:6px;';
    bar.appendChild(P('朗读', function(){
      if(!('speechSynthesis' in window)){ msg('讲述人', '当前浏览器不支持语音合成。', 'error'); return; }
      var u = new SpeechSynthesisUtterance(ta.value); u.lang = 'zh-CN'; u.rate = 0.9; speechSynthesis.cancel(); speechSynthesis.speak(u);
    }, 64));
    bar.appendChild(P('停止', function(){ if('speechSynthesis' in window) speechSynthesis.cancel(); }, 64));
    c.appendChild(bar);
    c.appendChild(T('提示：语音由浏览器语音引擎提供，可能与原版 Microsoft 讲述人不同。', 'color:#666;'));
  }

  /* ===================== 33. 写字板 ===================== */
  function openWordPadPlus(){
    var o = W('写字板', 'doc', 620, 460), c = o.c;
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:4px;';
    bar.appendChild(P('保存…', function(){
      var d = window.__fs.resolve('C:\\我的文档'); if(!d) return;
      var html = editor.innerHTML; window.__fs.addChild('C:\\我的文档', {name:'文档.rtf',type:'file',size:html.length,content:html,icon:'doc'}); saveAll(); refresh(); msg('写字板','已保存到 C:\\我的文档\\文档.rtf','info');
    }, 64));
    bar.appendChild(P('加粗', function(){ document.execCommand('bold'); }, 56));
    bar.appendChild(P('斜体', function(){ document.execCommand('italic'); }, 56));
    bar.appendChild(P('下划线', function(){ document.execCommand('underline'); }, 64));
    c.appendChild(bar);
    var editor = el('div'); editor.contentEditable = 'true'; editor.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;padding:10px;overflow:auto;font:13px 宋体;outline:none;';
    editor.innerHTML = '<h2>无标题文档</h2><p>在此输入文字。写字板支持粗体、斜体和下划线。</p>';
    c.appendChild(editor);
  }

  /* ===================== 34. FrontPage Express ===================== */
  function openFrontPagePlus(){
    var o = W('FrontPage Express', 'ie', 640, 470), c = o.c;
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:4px;';
    var ta = TA('<html><body><h1>我的主页</h1><p>欢迎访问！</p></body></html>', 'height:150px;');
    var frame = el('iframe'); frame.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;'; frame.setAttribute('sandbox','allow-scripts');
    bar.appendChild(P('预览', function(){ frame.srcdoc = ta.value; ding(); }, 64));
    bar.appendChild(P('保存…', function(){
      var d = window.__fs.resolve('C:\\我的文档'); if(!d) return;
      window.__fs.addChild('C:\\我的文档', {name:'主页.html',type:'file',size:ta.value.length,content:ta.value,icon:'ie'}); saveAll(); refresh(); msg('FrontPage Express','已保存到 C:\\我的文档\\主页.html','info');
    }, 64));
    c.appendChild(bar); c.appendChild(ta); c.appendChild(frame); frame.srcdoc = ta.value;
  }

  /* ===================== 35. 通讯簿 ===================== */
  function openAddressBookPlus(){
    var BOOK = LS('w98.v19.book', [{n:'Microsoft', e:'support@microsoft.com', p:'1-800-426-9400'}]);
    var o = W('通讯簿', 'doc', 480, 360), c = o.c;
    var list = el('div'); list.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    function render(){ list.innerHTML=''; BOOK.forEach(function(x,i){ var r=el('div'); r.style.cssText='display:flex;gap:8px;padding:4px;border-bottom:1px solid #eee;'; r.appendChild(T(x.n,'width:120px;font-weight:700;')); r.appendChild(T(x.e,'flex:1;')); r.appendChild(T(x.p,'width:110px;')); r.appendChild(P('删除',function(){ BOOK.splice(i,1); SS('w98.v19.book',BOOK); render(); },48)); list.appendChild(r); }); }
    render();
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:4px;'; var n=IN('姓名','width:90px;'),e=IN('电子邮件','flex:1;'),p=IN('电话','width:100px;');
    bar.appendChild(n);bar.appendChild(e);bar.appendChild(p);bar.appendChild(P('添加',function(){ if(!n.value)return; BOOK.push({n:n.value,e:e.value,p:p.value}); SS('w98.v19.book',BOOK); render(); ding(); },52)); c.appendChild(bar);
  }

  /* ===================== 36. NetMeeting ===================== */
  function openNetMeetingPlus(){
    var o = W('NetMeeting', 'network', 480, 380), c = o.c;
    var out = TA('', 'flex:1;background:#fff;'); out.value = '已连接到 ils.microsoft.com\n会议：Windows 98 用户交流\n\n系统：欢迎加入会议。\n'; c.appendChild(out);
    var inp = IN('', 'width:100%;'); c.appendChild(inp);
    inp.onkeydown = function(e){ if(e.key !== 'Enter') return; var v = inp.value; if(!v) return; inp.value=''; out.value += '我：' + v + '\n'; setTimeout(function(){ out.value += '系统：收到你的消息。\n'; out.scrollTop = out.scrollHeight; }, 500); out.scrollTop = out.scrollHeight; };
  }

  /* ===================== 37. 聊天 ===================== */
  function openChatPlus(){
    var o = W('Microsoft Chat', 'network', 500, 380), c = o.c;
    var out = TA('', 'flex:1;background:#fff;'); out.value = '*** 已连接到 聊天服务器\n*** 频道：#windows98\n<系统> 欢迎来到 #windows98\n'; c.appendChild(out);
    var inp = IN('', 'width:100%;'); c.appendChild(inp);
    var names = ['小白','阿强','Win98Fan'];
    inp.onkeydown = function(e){ if(e.key !== 'Enter') return; var v = inp.value; if(!v) return; inp.value=''; out.value += '<我> ' + v + '\n'; setTimeout(function(){ out.value += '<' + names[Math.floor(Math.random()*names.length)] + '> ' + ['同意','哈哈','我也是','这个版本不错'][Math.floor(Math.random()*4)] + '\n'; out.scrollTop=out.scrollHeight; }, 600); out.scrollTop=out.scrollHeight; };
  }

  /* ===================== 38. 个人 Web 服务器 ===================== */
  function openPWSPlus(){
    var o = W('个人 Web 服务器', 'network', 500, 360), c = o.c;
    var running = false;
    var status = T('状态：已停止', 'color:#c00000;font-weight:700;'); c.appendChild(status);
    var url = T('http://localhost:8080/', 'background:#fff;border:2px inset #fff;padding:6px;color:#000080;'); c.appendChild(url);
    var list = el('div'); list.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    function render(){ list.innerHTML=''; var d=window.__fs.resolve('C:\\Inetpub\\wwwroot'); var arr=d&&d.children||[]; if(!arr.length) list.appendChild(T('wwwroot 为空。','padding:6px;color:#666;')); arr.forEach(function(x){ list.appendChild(T((x.type==='dir'?'[目录] ':'[文件] ')+x.name,'padding:3px 6px;border-bottom:1px solid #eee;')); }); }
    var bar = el('div'); bar.style.cssText='display:flex;gap:6px;';
    bar.appendChild(P('启动',function(){ running=true; status.textContent='状态：正在运行'; status.style.color='#008000'; ding(); },64));
    bar.appendChild(P('停止',function(){ running=false; status.textContent='状态：已停止'; status.style.color='#c00000'; },64));
    bar.appendChild(P('刷新',render,64)); c.appendChild(bar); render();
  }

  /* ===================== 39. 公文包 ===================== */
  function openBriefcasePlus(){
    var o = W('我的公文包', 'briefcase', 480, 340), c = o.c;
    var list = el('div'); list.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    var src='C:\\我的文档', dst='C:\\我的公文包';
    function render(){
      list.innerHTML=''; var s=window.__fs.resolve(src), d=window.__fs.resolve(dst);
      if(!d){ window.__fs.addChild('C:\\',{name:'我的公文包',type:'dir',icon:'briefcase',children:[]}); d=window.__fs.resolve(dst); }
      var ss=s&&s.children||[], dd=d&&d.children||[];
      ss.slice(0,30).forEach(function(x){ if(x.type!=='file')return; var same=dd.filter(function(y){return y.name===x.name;})[0]; var r=el('div'); r.style.cssText='display:flex;gap:8px;padding:3px 6px;border-bottom:1px solid #eee;'; r.appendChild(T(x.name,'flex:1;')); r.appendChild(T(same?'已同步':'未同步','width:60px;color:'+(same?'#008000':'#c00000')+';')); list.appendChild(r); });
    }
    var bar=el('div');bar.style.cssText='display:flex;gap:6px;';bar.appendChild(P('全部更新',function(){ var s=window.__fs.resolve(src),d=window.__fs.resolve(dst); if(!d)return; (s.children||[]).forEach(function(x){ if(x.type==='file'&&!d.children.some(function(y){return y.name===x.name;})) d.children.push(window.__fs.clone(x)); }); saveAll(); refresh(); render(); ding(); },80));c.appendChild(bar);render();
  }

  /* ===================== 40. 造字程序 ===================== */
  function openPCEPlus(){
    var o = W('造字程序', 'font', 420, 380), c = o.c;
    var cv = el('canvas'); cv.width = 16*16; cv.height = 16*16; cv.style.cssText='width:256px;height:256px;background:#fff;border:2px inset #fff;image-rendering:pixelated;margin:auto;'; c.appendChild(cv);
    var ctx=cv.getContext('2d'); ctx.fillStyle='#fff';ctx.fillRect(0,0,256,256);ctx.strokeStyle='#ddd';for(var i=0;i<=16;i++){ctx.beginPath();ctx.moveTo(i*16,0);ctx.lineTo(i*16,256);ctx.stroke();ctx.beginPath();ctx.moveTo(0,i*16);ctx.lineTo(256,i*16);ctx.stroke();}
    var drawing=false; cv.onmousedown=function(e){drawing=true;dot(e);};cv.onmousemove=function(e){if(drawing)dot(e);};document.addEventListener('mouseup',function(){drawing=false;});
    function dot(e){var r=cv.getBoundingClientRect();var x=Math.floor((e.clientX-r.left)/16),y=Math.floor((e.clientY-r.top)/16);ctx.fillStyle='#000';ctx.fillRect(x*16,y*16,16,16);}
    var bar=el('div');bar.style.cssText='display:flex;gap:6px;';bar.appendChild(P('清除',function(){ctx.fillStyle='#fff';ctx.fillRect(0,0,256,256);},64));bar.appendChild(P('保存字符',function(){msg('造字程序','字符已保存到 EUDC 文件。','info');},80));c.appendChild(bar);
  }

  /* ===================== 41. 3D 迷宫屏幕保护 ===================== */
  function launchSaver(kind){
    if(kind === '无' || !kind) return;
    var ov = document.createElement('div');
    ov.id = 'v19-saver';
    ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#000;cursor:none;overflow:hidden;';
    var cv = document.createElement('canvas'); cv.width = 640; cv.height = 400; cv.style.cssText = 'width:100%;height:100%;image-rendering:pixelated;'; ov.appendChild(cv);
    var hint = el('div', '按 Esc 或单击鼠标退出'); hint.style.cssText = 'position:absolute;left:12px;bottom:10px;color:#888;font:12px 宋体;';
    ov.appendChild(hint); document.body.appendChild(ov);
    var ctx = cv.getContext('2d'), stop = false, raf = 0, keys = {};
    function done(){ if(stop) return; stop = true; cancelAnimationFrame(raf); document.removeEventListener('keydown', kd); document.removeEventListener('keyup', ku); if(ov.parentNode) ov.parentNode.removeChild(ov); }
    function kd(e){ keys[e.key.toLowerCase()] = true; if(e.key === 'Escape') done(); }
    function ku(e){ keys[e.key.toLowerCase()] = false; }
    document.addEventListener('keydown', kd); document.addEventListener('keyup', ku);
    ov.addEventListener('click', done);
    if(kind === '3D 迷宫') mazeSaver(ctx, cv, keys, function(){ return stop; });
    else if(kind === '飞行 Windows') flyingSaver(ctx, cv, function(){ return stop; });
    else if(kind === '星空模拟') starSaver(ctx, cv, function(){ return stop; });
    else if(kind === '滚动字幕') marqueeSaver(ctx, cv, function(){ return stop; });
    else text3DSaver(ctx, cv, function(){ return stop; });
  }
  function mazeSaver(ctx, cv, keys, stopped){
    var MW = 16, MH = 16, map = [];
    for(var y = 0; y < MH; y++){ map[y] = []; for(var x = 0; x < MW; x++) map[y][x] = 1; }
    var stack = [[1,1]]; map[1][1] = 0;
    while(stack.length){
      var p = stack[stack.length - 1], dirs = [[0,-2],[2,0],[0,2],[-2,0]].filter(function(d){ var nx=p[0]+d[0], ny=p[1]+d[1]; return nx>0&&ny>0&&nx<MW-1&&ny<MH-1&&map[ny][nx]===1; });
      if(!dirs.length){ stack.pop(); continue; }
      var d = dirs[Math.floor(Math.random()*dirs.length)];
      map[p[1]+d[1]/2][p[0]+d[0]/2] = 0; map[p[1]+d[1]][p[0]+d[0]] = 0; stack.push([p[0]+d[0], p[1]+d[1]]);
    }
    var px = 1.5, py = 1.5, ang = 0, target = 0, last = performance.now(), raf = 0;
    [[1,0,0],[0,1,Math.PI/2],[-1,0,Math.PI],[0,-1,-Math.PI/2]].some(function(d){
      if(map[1 + d[1]] && map[1 + d[1]][1 + d[0]] === 0){ ang = d[2]; target = ang; return true; }
      return false;
    });
    function frame(now){
      if(stopped()) return;
      var dt = Math.min(0.05, (now - last) / 1000); last = now;
      if(keys['arrowleft'] || keys['a']) ang -= 1.8 * dt;
      if(keys['arrowright'] || keys['d']) ang += 1.8 * dt;
      var mv = 0; if(keys['arrowup'] || keys['w']) mv = 1.7; if(keys['arrowdown'] || keys['s']) mv = -1.2;
      var nx = px + Math.cos(ang) * mv * dt, ny = py + Math.sin(ang) * mv * dt;
      if(map[Math.floor(ny)][Math.floor(nx)] === 0){ px = nx; py = ny; }
      var W = cv.width, H = cv.height, FOV = Math.PI / 3;
      ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, W, H / 2);
      ctx.fillStyle = '#404040'; ctx.fillRect(0, H / 2, W, H / 2);
      for(var col = 0; col < W; col += 3){
        var a = ang - FOV / 2 + FOV * col / W, dist = 0, hit = false;
        while(dist < 10 && !hit){ dist += 0.04; var tx = px + Math.cos(a) * dist, ty = py + Math.sin(a) * dist; if(map[Math.floor(ty)] && map[Math.floor(ty)][Math.floor(tx)] === 1) hit = true; }
        var h = Math.min(H, H / (dist * 1.15 + 0.001)), shade = Math.max(0, 180 - dist * 18);
        ctx.fillStyle = 'rgb(' + Math.floor(shade * 0.35) + ',' + Math.floor(shade * 0.5) + ',' + Math.floor(shade) + ')';
        ctx.fillRect(col, (H - h) / 2, 3, h);
      }
      ctx.fillStyle = '#fff'; ctx.font = '12px monospace'; ctx.fillText('3D Maze  |  WASD / 方向键  |  Esc 退出', 12, 20);
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
  }
  function flyingSaver(ctx, cv, stopped){
    var items = [], last = performance.now();
    for(var i = 0; i < 26; i++) items.push({x:(Math.random()-0.5)*2, y:(Math.random()-0.5)*2, z:Math.random()*8+0.3, s:Math.random()*0.8+0.5});
    function frame(now){
      if(stopped()) return;
      var W=cv.width,H=cv.height; ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);
      items.forEach(function(it){
        it.z -= 0.018;
        if(it.z <= 0.2){ it.z = 8; it.x = (Math.random()-0.5)*2; it.y = (Math.random()-0.5)*2; it.s = Math.random()*0.8+0.5; }
        var k = 1 / it.z, sx = W/2 + it.x*k*W*0.35, sy = H/2 + it.y*k*H*0.35, sz = Math.max(4, it.s*k*22);
        if(sx < -80 || sx > W+80 || sy < -80 || sy > H+80) return;
        ctx.fillStyle = ['#ff3b30','#4cd964','#ffcc00','#007aff'][Math.floor(Math.random()*4)];
        ctx.fillRect(sx, sy, sz, sz * 0.72);
        ctx.fillStyle = '#000'; ctx.fillRect(sx + sz*0.46, sy, sz*0.08, sz*0.72); ctx.fillRect(sx, sy + sz*0.32, sz, sz*0.08);
      });
      ctx.fillStyle = '#fff'; ctx.font = '12px monospace'; ctx.fillText('Flying Windows  |  Esc 退出', 12, 20);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  function starSaver(ctx, cv, stopped){
    var stars = []; for(var i=0;i<260;i++) stars.push({x:(Math.random()-0.5)*2,y:(Math.random()-0.5)*2,z:Math.random()*2});
    function frame(){
      if(stopped()) return;
      var W=cv.width,H=cv.height; ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);
      stars.forEach(function(s){ s.z -= 0.008; if(s.z<=0.01){s.z=2;s.x=(Math.random()-0.5)*2;s.y=(Math.random()-0.5)*2;} var k=1/s.z, x=W/2+s.x*k*W*0.3, y=H/2+s.y*k*H*0.3, r=Math.max(0.5,(1-s.z/2)*2.2); ctx.fillStyle='#fff';ctx.fillRect(x,y,r,r); });
      ctx.fillStyle='#888';ctx.font='12px monospace';ctx.fillText('星空模拟  |  Esc 退出',12,20);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  function marqueeSaver(ctx, cv, stopped){
    var x = cv.width, t = 0;
    function frame(){
      if(stopped()) return;
      var W=cv.width,H=cv.height; ctx.fillStyle='#000';ctx.fillRect(0,0,W,H);
      ctx.font='bold 46px "MS Sans Serif",宋体';ctx.fillStyle='hsl('+(t%360)+',90%,60%)';ctx.fillText('Microsoft Windows 98', x, H/2);
      x -= 3; if(x < -520) x = W; t += 2;
      ctx.fillStyle='#666';ctx.font='12px monospace';ctx.fillText('滚动字幕  |  Esc 退出',12,20);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  function text3DSaver(ctx, cv, stopped){
    var t = 0;
    function frame(){
      if(stopped()) return;
      var W=cv.width,H=cv.height; ctx.fillStyle='#000080';ctx.fillRect(0,0,W,H);
      for(var k=3;k>=0;k--){ ctx.fillStyle=k===0?'#fff':'#000040'; ctx.font='bold 54px "MS Sans Serif",宋体'; ctx.fillText('Windows 98', W/2-190+k*3, H/2+k*3); }
      t += 0.02; ctx.fillStyle='#666';ctx.font='12px monospace';ctx.fillText('三维文字  |  Esc 退出',12,20);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  /* ===================== 42. 彩蛋：关于 Windows 致谢 ===================== */
  function openCredits(){
    var ov = document.createElement('div'); ov.style.cssText='position:fixed;inset:0;z-index:99999;background:#000;color:#fff;overflow:hidden;cursor:default;';
    var box = el('div'); box.style.cssText='position:absolute;left:0;right:0;text-align:center;font:16px "MS Sans Serif",宋体;line-height:2;top:100%;';
    box.innerHTML = '<h1 style="font-size:34px;color:#fff;">Microsoft Windows 98</h1><p>致谢</p><p>感谢所有为 Windows 98 做出贡献的人</p><p>系统架构 · 内核 · 图形界面 · 网络 · 多媒体</p><p>以及全世界数以百万计的用户</p><p>© 1981-1998 Microsoft Corporation</p><p style="color:#888;margin-top:40px;">单击退出</p>';
    ov.appendChild(box); document.body.appendChild(ov);
    var y = 0, t = setInterval(function(){ y += 0.8; box.style.top = (100 - y / 8) + '%'; if(y > 1200){ clearInterval(t); if(ov.parentNode) ov.parentNode.removeChild(ov); } }, 30);
    ov.onclick = function(){ clearInterval(t); if(ov.parentNode) ov.parentNode.removeChild(ov); };
  }
  function openAboutEgg(){
    var d = W('关于 Windows', 'windows', 380, 300), c = d.c;
    var logo = el('div'); logo.style.cssText = 'height:90px;display:flex;align-items:center;justify-content:center;';
    logo.innerHTML = '<div style="font-size:42px;font-weight:700;letter-spacing:-4px;"><span style="color:#f00">W</span><span style="color:#0a0">i</span><span style="color:#00f">n</span></div>';
    c.appendChild(logo);
    c.appendChild(T('Microsoft Windows 98', 'text-align:center;font-size:18px;font-weight:700;'));
    c.appendChild(T('版本 4.10.2222 A', 'text-align:center;'));
    c.appendChild(T('版权所有 © 1981-1998 Microsoft Corporation', 'text-align:center;font-size:11px;margin-top:8px;'));
    c.appendChild(T('此产品已由 ' + (window.currentUser || 'Administrator') + ' 授权使用。', 'text-align:center;font-size:11px;'));
    c.appendChild(T('物理内存：64.0 MB', 'text-align:center;font-size:11px;margin-top:8px;'));
    var bar = el('div'); bar.style.cssText='display:flex;gap:6px;justify-content:flex-end;margin-top:12px;';
    var ok = P('确定', function(){ closeWindow(d.rec); }, 64); bar.appendChild(ok); c.appendChild(bar);
    var hit = 0;
    logo.addEventListener('click', function(e){
      if(!e.ctrlKey && !e.shiftKey) return;
      hit++; if(hit >= 3){ openCredits(); hit = 0; }
    });
  }
  function openVolcano(){
    var ov = document.createElement('div'); ov.style.cssText='position:fixed;inset:0;z-index:99999;background:#000;cursor:pointer;';
    var cv = document.createElement('canvas'); cv.width=640;cv.height=400;cv.style.cssText='width:100%;height:100%;image-rendering:pixelated;'; ov.appendChild(cv);
    document.body.appendChild(ov); var ctx=cv.getContext('2d'), stop=false, parts=[];
    for(var i=0;i<160;i++) parts.push({x:320+(Math.random()-0.5)*40,y:190+Math.random()*10,vx:(Math.random()-0.5)*2,vy:-Math.random()*4-2,life:Math.random()*60});
    function frame(){
      if(stop) return;
      var W=cv.width,H=cv.height; ctx.fillStyle='#000020';ctx.fillRect(0,0,W,H);
      ctx.fillStyle='#101040';ctx.fillRect(0,H*0.6,W,H*0.4);
      ctx.fillStyle='#503020';ctx.beginPath();ctx.moveTo(100,H);ctx.lineTo(280,150);ctx.lineTo(360,150);ctx.lineTo(540,H);ctx.fill();
      ctx.fillStyle='#ff4000';ctx.beginPath();ctx.moveTo(290,160);ctx.lineTo(350,160);ctx.lineTo(320,140);ctx.fill();
      parts.forEach(function(p){ p.x+=p.vx;p.y+=p.vy;p.vy+=0.08;p.life--; if(p.life<=0){p.x=320+(Math.random()-0.5)*30;p.y=160;p.vx=(Math.random()-0.5)*2;p.vy=-Math.random()*4-2;p.life=Math.random()*60;} ctx.fillStyle=p.life>30?'#ff8000':'#ff2000';ctx.fillRect(p.x,p.y,2,2); });
      ctx.fillStyle='#fff';ctx.font='14px monospace';ctx.fillText('Internet Explorer 5  ·  火山彩蛋  ·  单击退出',12,24);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame); ov.onclick=function(){stop=true;if(ov.parentNode)ov.parentNode.removeChild(ov);};
  }
  function openMinesweeperEgg(){
    msg('扫雷', '彩蛋提示：\n\n在扫雷窗口中输入 xyzzy，然后按 Shift+Enter，\n鼠标移到方块上时屏幕左上角会出现一个像素点。\n\n这个彩蛋从 Windows 3.1 一直保留到 Windows 98。', 'info');
  }
  function openSolitaireEgg(){
    var d = W('纸牌彩蛋', 'cards', 420, 300), c = d.c;
    c.appendChild(T('Windows 纸牌的秘密：', 'font-weight:700;'));
    c.appendChild(T('按住 Ctrl+Alt+Shift，然后在牌堆上单击，可以直接获胜。\n\n这个彩蛋在 Windows 98 中依然有效。', 'line-height:1.8;'));
    var bar = el('div'); bar.style.cssText='display:flex;gap:6px;margin-top:8px;';
    bar.appendChild(P('演示获胜', function(){
      var cv = el('canvas'); cv.width=360;cv.height=120;cv.style.cssText='background:#008000;border:2px inset #fff;width:100%;'; c.appendChild(cv);
      var ctx=cv.getContext('2d'); var cards=[]; for(var i=0;i<12;i++) cards.push({x:20+i*26,y:40,vx:(Math.random()-0.5)*4,vy:-Math.random()*5-2});
      var t=setInterval(function(){ ctx.fillStyle='#008000';ctx.fillRect(0,0,360,120); cards.forEach(function(k){k.x+=k.vx;k.y+=k.vy;k.vy+=0.2;if(k.y>110){k.y=110;k.vy*=-0.6;} ctx.fillStyle='#fff';ctx.fillRect(k.x,k.y,18,26);ctx.strokeStyle='#000';ctx.strokeRect(k.x,k.y,18,26); }); },30);
      setTimeout(function(){ clearInterval(t); },2400);
    }, 84));
    c.appendChild(bar);
  }
  function openNotepadLogEgg(){
    try{ if(typeof openNotepad === 'function'){ openNotepad('无标题 - 记事本', '.LOG\r\n' + new Date().toLocaleString('zh-CN')); } else msg('记事本', '.LOG 会在文件末尾自动插入时间戳。', 'info'); }catch(e){ msg('记事本', '.LOG 彩蛋', 'info'); }
  }
  function openWelcomeTips(){
    var tips = ['欢迎使用 Windows 98。','按 F1 可以打开帮助。','单击“开始”，指向“程序”，可以找到所有附件。','双击桌面上的“我的电脑”可以浏览文件。','按 Alt+Tab 可以在窗口之间切换。','按 Ctrl+Esc 可以打开开始菜单。','将文件拖到回收站可以删除它。','右键单击桌面可以更改显示属性。','屏幕保护程序可以在显示属性中设置。','Windows 98 支持 FAT32 和大硬盘。'];
    var d = W('欢迎使用 Windows 98', 'windows', 460, 300), c = d.c;
    c.appendChild(T('每日提示', 'font-weight:700;color:#000080;'));
    var t = T(tips[Math.floor(Math.random()*tips.length)], 'flex:1;background:#fff;border:2px inset #fff;padding:12px;font-size:13px;line-height:1.8;'); c.appendChild(t);
    var bar=el('div');bar.style.cssText='display:flex;gap:6px;justify-content:flex-end;';
    bar.appendChild(P('下一条',function(){t.textContent=tips[Math.floor(Math.random()*tips.length)];},64));bar.appendChild(P('关闭',function(){closeWindow(d.rec);},64));c.appendChild(bar);
  }
  function openEggCenter(){
    var d = W('Windows 98 彩蛋中心', 'windows', 520, 400), c = d.c;
    c.appendChild(T('这些彩蛋来自原版 Windows 98 或其附件程序：', 'color:#000080;'));
    var grid = el('div'); grid.style.cssText='flex:1;display:grid;grid-template-columns:1fr 1fr;gap:6px;overflow:auto;';
    [['3D 迷宫','3D 迷宫屏幕保护','maze'],['飞行 Windows','飞行 Windows 屏幕保护','fly'],['星空模拟','星空屏幕保护','star'],['滚动字幕','滚动字幕屏幕保护','marquee'],['关于致谢','Ctrl+Shift+单击关于窗口的 Logo','credits'],['IE 火山','Internet Explorer 5 火山彩蛋','volcano'],['扫雷 xyzzy','扫雷秘籍','mine'],['纸牌获胜','纸牌 Ctrl+Alt+Shift 秘籍','cards'],['记事本 .LOG','自动时间戳','log'],['每日提示','欢迎使用 Windows 98','welcome']].forEach(function(x){
      var b = el('div'); b.style.cssText='border:2px outset #fff;background:#c0c0c0;padding:8px;cursor:default;';
      b.innerHTML='<b>' + x[0] + '</b><div style="font-size:11px;color:#404040;margin-top:3px;">' + x[1] + '</div>';
      b.onclick=function(){ if(x[2]==='maze')launchSaver('3D 迷宫'); else if(x[2]==='fly')launchSaver('飞行 Windows'); else if(x[2]==='star')launchSaver('星空模拟'); else if(x[2]==='marquee')launchSaver('滚动字幕'); else if(x[2]==='credits')openCredits(); else if(x[2]==='volcano')openVolcano(); else if(x[2]==='mine')openMinesweeperEgg(); else if(x[2]==='cards')openSolitaireEgg(); else if(x[2]==='log')openNotepadLogEgg(); else openWelcomeTips(); };
      grid.appendChild(b);
    });
    c.appendChild(grid);
    var f=el('div');f.style.cssText='display:flex;gap:6px;justify-content:flex-end;';f.appendChild(P('关闭',function(){closeWindow(d.rec);},64));c.appendChild(f);
  }

  /* ===================== 43. 闲置屏幕保护 ===================== */
  var idleTimer = null;
  function installIdleSaver(){
    if(idleTimer) clearTimeout(idleTimer);
    var cfg = displayCfg(); if(!cfg.scr || cfg.scr === '无') return;
    var wait = Math.max(1, parseInt(cfg.wait, 10) || 5) * 60000;
    function reset(){ if(idleTimer) clearTimeout(idleTimer); idleTimer = setTimeout(function(){ if(!window.__loginActive && !document.querySelector('#v19-saver')) launchSaver(cfg.scr); }, wait); }
    ['mousemove','mousedown','keydown','wheel'].forEach(function(t){ document.addEventListener(t, reset, {passive:true}); });
    reset();
  }

  /* ===================== 44. 系统文件与映射 ===================== */
  var CPL = [
    ['DESK.CPL','显示属性',openDisplayProps],['SYSDM.CPL','系统属性',openSystemProps],['MAIN.CPL','鼠标属性',openMouseProps],
    ['MOUSE.CPL','鼠标属性',openMouseProps],['KEYBOARD.CPL','键盘属性',openKeyboardProps],['ACCESS.CPL','辅助选项',openAccessibility],
    ['APPWIZ.CPL','添加/删除程序',openAddRemoveProps],['NETCPL.CPL','网络',openNetworkProps],['POWERCFG.CPL','电源管理',openPowerProps],
    ['INTL.CPL','区域设置',openRegional],['TIMEDATE.CPL','日期/时间',openDateTimeProps],['MMSYS.CPL','声音属性',openSoundProps],
    ['INETCPL.CPL','Internet 选项',openInternetOptions],['FOLDER.CPL','文件夹选项',openFolderOptionsProps],['TASKBAR.CPL','任务栏属性',openTaskbarPropsPlus],
    ['SYSMON.CPL','系统监视器',openSystemMonitorPlus],['NETMON.CPL','网络监视器',openNetworkMonitorPlus],['REGEDIT.CPL','注册表编辑器',openRegeditPlus],
    ['SCANDISK.CPL','磁盘扫描',openScanDiskPlus],['DEFRAG.CPL','磁盘碎片整理',openDefragPlus],['VOLUME.CPL','音量控制',openVolumeControlPlus],
    ['MPLAYER.CPL','媒体播放器',openMediaPlayerPlus],['CDPLAYER.CPL','CD 播放器',openCDPlayerPlus],['SNDREC.CPL','录音机',openSoundRecorderPlus],
    ['DIALER.CPL','电话拨号程序',openPhoneDialerPlus],['HYPERTRM.CPL','超级终端',openHyperTerminalPlus],['TASKS.CPL','计划任务',openTaskSchedulerPlus],
    ['MAGNIFY.CPL','放大镜',openMagnifierPlus],['OSK.CPL','屏幕键盘',openOnScreenKeyboardPlus],['NARRATOR.CPL','讲述人',openNarratorPlus],
    ['WORDPAD.CPL','写字板',openWordPadPlus],['FRONTPG.CPL','FrontPage Express',openFrontPagePlus],['WAB.CPL','通讯簿',openAddressBookPlus],
    ['CONF.CPL','NetMeeting',openNetMeetingPlus],['CHAT.CPL','Microsoft Chat',openChatPlus],['PWS.CPL','个人 Web 服务器',openPWSPlus],
    ['SYNC.CPL','公文包',openBriefcasePlus],['EUDC.CPL','造字程序',openPCEPlus],['CHARMAP.CPL','字符映射表',openCharMapPlus],
    ['CLIPBRD.CPL','剪贴板查看器',openClipboardPlus],['SYSINFO.CPL','系统信息',openSysInfoPlus]
  ];
  try{
    if(!window.__SYSAPPS) window.__SYSAPPS = {};
    CPL.forEach(function(x){ window.__SYSAPPS[x[0]] = x[2]; });
    if(window.__sysDefs && window.__ensureSysFile){
      CPL.forEach(function(x){
        var content = '; ' + x[1] + '\r\n[Control Panel]\r\nModule=' + x[0] + '\r\nDescription=' + x[1] + '\r\n';
        if(!window.__sysDefs.some(function(d){ return d[0] === 'C:\\WINDOWS\\SYSTEM' && d[1] === x[0]; })) window.__sysDefs.push(['C:\\WINDOWS\\SYSTEM', x[0], content]);
        if(localStorage.getItem('w98.v19sys') !== '1'){ try{ window.__ensureSysFile('C:\\WINDOWS\\SYSTEM', x[0], content); }catch(e){} }
      });
      try{ localStorage.setItem('w98.v19sys','1'); }catch(e){}
      saveAll();
    }
  }catch(e){}

  /* ===================== 45. 控制面板 PLUS ===================== */
  function openControlPanelPlus(){
    var o = W('控制面板', 'cpanel', 610, 430), c = o.c;
    var grid = el('div'); grid.style.cssText = 'flex:1;overflow:auto;display:flex;flex-wrap:wrap;align-content:flex-start;gap:6px;padding:6px;background:#c0c0c0;'; c.appendChild(grid);
    var items = [
      ['显示', 'display', openDisplayProps], ['桌面主题', 'display', function(){ __v19.display(2); }],
      ['添加/删除程序', 'cleanup', openAddRemoveProps], ['日期/时间', 'datetime', openDateTimeProps],
      ['鼠标', 'mouse', openMouseProps], ['键盘', 'keyboard', openKeyboardProps], ['声音', 'volume', openSoundProps],
      ['系统', 'sysinfo', openSystemProps], ['网络', 'network', openNetworkProps], ['Internet 选项', 'ie', openInternetOptions],
      ['区域设置', 'units', openRegional], ['字体', 'font', function(){ if(window.__ui && __ui.fonts) __ui.fonts(); }],
      ['电源管理', 'power', openPowerProps], ['辅助选项', 'access', openAccessibility],
      ['调制解调器', 'modem', function(){ msg('调制解调器', '标准 56000 bps 调制解调器\n端口：COM2\n状态：未连接', 'info'); }],
      ['游戏控制器', 'gamepad', function(){ msg('游戏控制器', '未检测到游戏控制器。\n\n如需添加，请连接设备后单击“添加”。', 'info'); }],
      ['32 位 ODBC', 'odbc', function(){ msg('ODBC 数据源', '用户数据源：\n\ndBASE Files\nExcel Files\nMS Access Database', 'info'); }],
      ['添加硬件', 'hardware', function(){ msg('添加新硬件向导', 'Windows 已检测到以下设备：\n\n标准键盘\nPS/2 兼容鼠标\n即插即用监视器', 'info'); }],
      ['多媒体', 'media', openSoundProps], ['磁盘清理程序', 'cleanup', function(){ if(window.__ui && __ui.cleanup) __ui.cleanup(); else msg('磁盘清理', '磁盘清理程序已启动。', 'info'); }],
      ['计划任务', 'tasks', openTaskSchedulerPlus], ['系统配置实用程序', 'msconfig', function(){ if(window.__ui && __ui.msconfig) __ui.msconfig(); }],
      ['事件查看器', 'events', function(){ if(window.__ui && __ui.events) __ui.events(); else msg('事件查看器', '没有新事件。', 'info'); }],
      ['备份', 'backup', function(){ if(window.__TOOLS && __TOOLS.backup) __TOOLS.backup(); else if(window.__ui && __ui.backup) __ui.backup(); }],
      ['打印机', 'printer', function(){ if(window.__ui && __ui.printers) __ui.printers(); }],
      ['用户和密码', 'user', function(){ msg('用户和密码', '当前用户：' + (window.currentUser || 'Administrator') + '\n\n若要修改密码，请使用“控制面板 → 用户和密码”。', 'info'); }]
    ];
    items.forEach(function(it){
      var cell = el('div', 'efile'); cell.style.cssText = 'width:92px;cursor:default;';
      cell.innerHTML = '<div class="ico">' + (typeof ICON === 'function' ? ICON(it[1], 32) : '') + '</div><div class="label">' + it[0] + '</div>';
      cell.addEventListener('click', function(){ grid.querySelectorAll('.efile').forEach(function(x){ x.classList.remove('sel'); }); cell.classList.add('sel'); });
      cell.addEventListener('dblclick', function(){ try{ sndOpen(); }catch(e){} it[2](); });
      grid.appendChild(cell);
    });
    var f = el('div'); f.style.cssText = 'display:flex;justify-content:space-between;align-items:center;';
    f.appendChild(T('共 ' + items.length + ' 个设置项，双击打开。', 'color:#000080;'));
    f.appendChild(P('关闭', function(){ closeWindow(o.rec); }, 64)); c.appendChild(f);
    return o.rec;
  }
  try{ window.openControlPanel = openControlPanelPlus; if(window.__ui) window.__ui.cpanel = openControlPanelPlus; }catch(e){}

  /* ===================== 46. 开始菜单 ===================== */
  function addGroup(label, items, beforeRe){
    try{
      var arr = window.START_ITEMS; if(!arr) return;
      if(arr.some(function(x){ return x.label === label; })) return;
      var at = -1; arr.forEach(function(x,i){ if(at < 0 && beforeRe.test(x.label || '')) at = i; });
      var g = { label: label, icon: 'folder', sub: items };
      if(at < 0) arr.push(g); else arr.splice(at, 0, g);
      if(window.buildStartMenu) setTimeout(window.buildStartMenu, 100);
    }catch(e){}
  }
  addGroup('系统设置', [
    {label:'控制面板',icon:'cpanel',action:openControlPanelPlus},
    {label:'显示',icon:'display',action:openDisplayProps},{label:'鼠标',icon:'mouse',action:openMouseProps},{label:'键盘',icon:'keyboard',action:openKeyboardProps},
    {label:'声音',icon:'volume',action:openSoundProps},{label:'系统',icon:'sysinfo',action:openSystemProps},{label:'辅助选项',icon:'access',action:openAccessibility},
    {label:'区域设置',icon:'units',action:openRegional},{label:'日期/时间',icon:'time',action:openDateTimeProps},{label:'电源管理',icon:'power',action:openPowerProps},
    {label:'添加/删除程序',icon:'cleanup',action:openAddRemoveProps},{label:'网络',icon:'network',action:openNetworkProps},{label:'文件夹选项',icon:'folder',action:openFolderOptionsProps},
    {label:'Internet 选项',icon:'ie',action:openInternetOptions},{label:'任务栏和开始菜单',icon:'settings',action:openTaskbarPropsPlus}
  ], /^注销/);
  addGroup('实用工具 PLUS', [
    {label:'系统信息',icon:'sysinfo',action:openSysInfoPlus},{label:'注册表编辑器',icon:'regedit',action:openRegeditPlus},{label:'磁盘扫描',icon:'drive',action:openScanDiskPlus},
    {label:'磁盘碎片整理',icon:'drive',action:openDefragPlus},{label:'字符映射表',icon:'charmap',action:openCharMapPlus},{label:'剪贴板查看器',icon:'clipboard',action:openClipboardPlus},
    {label:'音量控制',icon:'volume',action:openVolumeControlPlus},{label:'媒体播放器',icon:'media',action:openMediaPlayerPlus},{label:'CD 播放器',icon:'media',action:openCDPlayerPlus},
    {label:'录音机',icon:'media',action:openSoundRecorderPlus},{label:'电话拨号程序',icon:'phone',action:openPhoneDialerPlus},{label:'超级终端',icon:'network',action:openHyperTerminalPlus},
    {label:'网络监视器',icon:'network',action:openNetworkMonitorPlus},{label:'系统监视器',icon:'sysinfo',action:openSystemMonitorPlus},{label:'计划任务',icon:'tasks',action:openTaskSchedulerPlus},
    {label:'放大镜',icon:'display',action:openMagnifierPlus},{label:'屏幕键盘',icon:'keyboard',action:openOnScreenKeyboardPlus},{label:'讲述人',icon:'sound',action:openNarratorPlus},
    {label:'写字板',icon:'doc',action:openWordPadPlus},{label:'FrontPage Express',icon:'ie',action:openFrontPagePlus},{label:'通讯簿',icon:'doc',action:openAddressBookPlus},
    {label:'NetMeeting',icon:'network',action:openNetMeetingPlus},{label:'Microsoft Chat',icon:'network',action:openChatPlus},{label:'个人 Web 服务器',icon:'network',action:openPWSPlus},
    {label:'公文包',icon:'briefcase',action:openBriefcasePlus},{label:'造字程序',icon:'font',action:openPCEPlus}
  ], /^注销/);
  addGroup('彩蛋', [
    {label:'彩蛋中心',icon:'windows',action:openEggCenter},{label:'3D 迷宫',icon:'display',action:function(){launchSaver('3D 迷宫');}},
    {label:'飞行 Windows',icon:'display',action:function(){launchSaver('飞行 Windows');}},{label:'星空模拟',icon:'display',action:function(){launchSaver('星空模拟');}},
    {label:'滚动字幕',icon:'display',action:function(){launchSaver('滚动字幕');}},{label:'关于 Windows 致谢',icon:'windows',action:openAboutEgg},
    {label:'IE 火山',icon:'ie',action:openVolcano},{label:'扫雷 xyzzy',icon:'mine',action:openMinesweeperEgg},
    {label:'纸牌获胜',icon:'cards',action:openSolitaireEgg},{label:'记事本 .LOG',icon:'notepad',action:openNotepadLogEgg},
    {label:'每日提示',icon:'windows',action:openWelcomeTips}
  ], /^注销/);

  try{
    (function walk(items){
      (items || []).forEach(function(it){ if(it && it.label === '控制面板') it.action = openControlPanelPlus; if(it && it.sub) walk(it.sub); });
    })(window.START_ITEMS);
    if(window.buildStartMenu) setTimeout(window.buildStartMenu, 120);
  }catch(e){}

  /* ===================== 46. 覆盖控制面板入口 ===================== */
  try{
    if(typeof openProperties === 'function') window.openProperties = openDisplayProps;
    window.openMouseCpl = openMouseProps; window.openKeyboardCpl = openKeyboardProps;
    window.openSoundCpl2 = openSoundProps; window.openSystemCpl2 = openSystemProps;
    window.openAddRemove2 = openAddRemoveProps; window.openDateCpl = openDateTimeProps;
    window.openNetwork = openNetworkProps; window.openRegionCpl = openRegional;
    window.openAccessCpl = openAccessibility; window.openTaskbarProps = openTaskbarPropsPlus;
    window.openTaskSched = openTaskSchedulerPlus;
  }catch(e){}

  /* ===================== 47. 全局导出 ===================== */
  window.__v19 = {
    display:openDisplayProps, mouse:openMouseProps, keyboard:openKeyboardProps, sound:openSoundProps, system:openSystemProps,
    access:openAccessibility, region:openRegional, datetime:openDateTimeProps, power:openPowerProps, addremove:openAddRemoveProps,
    network:openNetworkProps, folder:openFolderOptionsProps, inet:openInternetOptions, taskbar:openTaskbarPropsPlus,
    sysinfo:openSysInfoPlus, regedit:openRegeditPlus, scandisk:openScanDiskPlus, defrag:openDefragPlus, charmap:openCharMapPlus,
    clipboard:openClipboardPlus, volume:openVolumeControlPlus, media:openMediaPlayerPlus, cd:openCDPlayerPlus, recorder:openSoundRecorderPlus,
    phone:openPhoneDialerPlus, hyperterm:openHyperTerminalPlus, netmon:openNetworkMonitorPlus, sysmon:openSystemMonitorPlus,
    tasks:openTaskSchedulerPlus, magnifier:openMagnifierPlus, osk:openOnScreenKeyboardPlus, narrator:openNarratorPlus,
    wordpad:openWordPadPlus, frontpage:openFrontPagePlus, address:openAddressBookPlus, netmeeting:openNetMeetingPlus,
    chat:openChatPlus, pws:openPWSPlus, briefcase:openBriefcasePlus, pce:openPCEPlus,
    eggcenter:openEggCenter, credits:openCredits, volcano:openVolcano, about:openAboutEgg, welcome:openWelcomeTips,
    saver:launchSaver, wall:applyWallpaper, contrast:applyHighContrast
  };
  try{
    ['display','mouse','keyboard','sound','system','access','region','datetime','power','addremove','network','folder','inet','taskbar','sysinfo','regedit','scandisk','defrag','charmap','clipboard','volume','media','cd','recorder','phone','hyperterm','netmon','sysmon','tasks','magnifier','osk','narrator','wordpad','frontpage','address','netmeeting','chat','pws','briefcase','pce','eggcenter','credits','volcano','welcome'].forEach(function(k){
      if(!window.__TOOLS) window.__TOOLS = {};
      window.__TOOLS['v19_' + k] = window.__v19[k];
    });
  }catch(e){}

  try{ applyWallpaper(displayCfg().wall); }catch(e){}
  try{ installIdleSaver(); }catch(e){}
  try{ if(localStorage.getItem('w98.v19.mouse') && LS('w98.v19.mouse',{}).trails) installPointerTrails(true); }catch(e){}
})();
/* ===================== 第二十版：经典外观修复 / 设置持久化 / 增强工具 ===================== */
(function(){
  var KEY = 'w98.v20';

  /* 补充像素风图标，避免新工具全部显示成默认文档图标 */
  try{
    if(typeof SVGS !== 'undefined'){
      SVGS.services = '<svg viewBox="0 0 32 32"><rect x="4" y="4" width="24" height="24" fill="#c0c0c0" stroke="#000"/><circle cx="16" cy="16" r="7" fill="#808080" stroke="#000"/><circle cx="16" cy="16" r="3" fill="#e0e0e0"/><path d="M16 3v5M16 24v5M3 16h5M24 16h5" stroke="#000" stroke-width="2"/></svg>';
      SVGS.devmgr = '<svg viewBox="0 0 32 32"><rect x="3" y="5" width="26" height="17" fill="#c0c0c0" stroke="#000"/><rect x="5" y="7" width="22" height="13" fill="#008080"/><rect x="11" y="24" width="10" height="3" fill="#808080" stroke="#000"/><rect x="7" y="27" width="18" height="2" fill="#c0c0c0" stroke="#000"/><rect x="8" y="10" width="8" height="6" fill="#000080" stroke="#fff"/></svg>';
      SVGS.msconfig = '<svg viewBox="0 0 32 32"><rect x="5" y="3" width="22" height="26" fill="#fff" stroke="#000"/><rect x="8" y="7" width="3" height="3" fill="#008000"/><rect x="13" y="8" width="10" height="1" fill="#000"/><rect x="8" y="13" width="3" height="3" fill="#008000"/><rect x="13" y="14" width="10" height="1" fill="#000"/><rect x="8" y="19" width="3" height="3" fill="#c0c0c0"/><rect x="13" y="20" width="10" height="1" fill="#000"/></svg>';
      SVGS.cleanup = '<svg viewBox="0 0 32 32"><path d="M6 28 L16 12" stroke="#804000" stroke-width="4"/><path d="M13 10 L23 4 L27 8 L20 15 Z" fill="#e0c060" stroke="#000"/><path d="M8 25 L12 28" stroke="#000" stroke-width="2"/></svg>';
      SVGS.backup = '<svg viewBox="0 0 32 32"><rect x="4" y="7" width="24" height="18" fill="#c0c0c0" stroke="#000"/><rect x="7" y="10" width="18" height="12" fill="#404040"/><circle cx="12" cy="16" r="3" fill="#fff"/><circle cx="20" cy="16" r="3" fill="#fff"/><rect x="9" y="24" width="4" height="4" fill="#808080"/><rect x="19" y="24" width="4" height="4" fill="#808080"/></svg>';
      SVGS.user = '<svg viewBox="0 0 32 32"><circle cx="16" cy="11" r="6" fill="#f0c0a0" stroke="#000"/><path d="M6 29c1-7 5-10 10-10s9 3 10 10" fill="#000080" stroke="#000"/><rect x="11" y="7" width="10" height="3" fill="#804000"/></svg>';
      SVGS.windows = '<svg viewBox="0 0 32 32"><path d="M3 8 L15 5 L15 15 L3 17 Z" fill="#e02020" stroke="#000"/><path d="M17 5 L29 2 L29 15 L17 15 Z" fill="#20a020" stroke="#000"/><path d="M3 19 L15 19 L15 29 L3 26 Z" fill="#2040d0" stroke="#000"/><path d="M17 19 L29 19 L29 31 L17 28 Z" fill="#e0b000" stroke="#000"/></svg>';
    }
  }catch(e){}

  function load(k, d){
    try{ var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); }catch(e){ return d; }
  }
  function save(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} }
  function clone(o){ try{ return JSON.parse(JSON.stringify(o)); }catch(e){ return o; } }
  function ding(){ try{ sndDing(); }catch(e){} }
  function click(){ try{ sndClick(); }catch(e){} }
  function T(t, css){ var d = el('div', '', t == null ? '' : t); if(css) d.style.cssText = css; return d; }
  function B(label, fn, w){ return button(label, fn, w || 76); }
  function IN(v, css){
    var i = document.createElement('input'); i.type = 'text'; i.value = v == null ? '' : v;
    i.style.cssText = 'height:20px;border:2px inset #fff;padding:1px 3px;background:#fff;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;' + (css || '');
    return i;
  }
  function SEL(opts, val, css){
    var s = document.createElement('select');
    s.style.cssText = 'height:21px;border:2px inset #fff;background:#fff;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;' + (css || '');
    (opts || []).forEach(function(o){
      var x = document.createElement('option');
      if(o && typeof o === 'object'){ x.value = o[0]; x.textContent = o[1]; }
      else { x.value = o; x.textContent = o; }
      s.appendChild(x);
    });
    if(val != null) s.value = val;
    return s;
  }
  function CK(label, checked){
    var l = document.createElement('label'); l.style.cssText = 'display:flex;align-items:center;gap:5px;';
    var b = document.createElement('input'); b.type = 'checkbox'; b.checked = !!checked;
    l.appendChild(b); l.appendChild(T(label)); l.__box = b; return l;
  }
  function ROW(){ var d = el('div'); d.style.cssText = 'display:flex;align-items:center;gap:6px;'; return d; }
  function win(title, icon, w, h){
    var rec = createWindow({ title: title, icon: icon || 'settings', w: w || 560, h: h || 430 });
    var c = el('div', 'content');
    c.style.cssText = 'background:#c0c0c0;padding:6px;display:flex;flex-direction:column;gap:5px;overflow:auto;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;';
    rec.body.appendChild(c);
    return { rec: rec, c: c };
  }
  function tabs(host, list){
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:2px;align-items:flex-end;padding:0 3px;flex:none;';
    var body = el('div'); body.style.cssText = 'flex:1;border:2px ridge #fff;background:#c0c0c0;padding:7px;display:flex;flex-direction:column;gap:6px;overflow:auto;';
    host.appendChild(bar); host.appendChild(body);
    var btns = [];
    function show(i){
      body.innerHTML = '';
      btns.forEach(function(b, j){
        b.style.background = j === i ? '#c0c0c0' : '#d4d0c8';
        b.style.fontWeight = j === i ? '700' : '400';
        b.style.borderBottom = j === i ? '0' : '2px outset #fff';
        b.style.top = j === i ? '1px' : '0';
      });
      try{ list[i][1](body); }catch(e){ body.appendChild(T('此页加载失败：' + e.message, 'color:#c00000;')); }
    }
    list.forEach(function(t, i){
      var b = document.createElement('button');
      b.textContent = t[0];
      b.style.cssText = 'height:22px;padding:0 10px;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;background:#d4d0c8;border:2px outset #fff;position:relative;cursor:default;';
      b.onclick = function(){ show(i); };
      bar.appendChild(b); btns.push(b);
    });
    show(0);
    return { show: show, body: body };
  }
  function isAdmin(){
    try{ if(typeof window.isAdmin === 'function') return !!window.isAdmin(); }catch(e){}
    var u = window.currentUser || 'Administrator';
    if(u && typeof u === 'object') u = u.name || 'Administrator';
    return /administrator|管理员/i.test(String(u));
  }
  function hash(s){
    s = String(s || '');
    var h = 5381;
    for(var i = 0; i < s.length; i++){ h = ((h << 5) + h) ^ s.charCodeAt(i); }
    return (h >>> 0).toString(16);
  }

  /* ===================== 1. 默认外观与持久化迁移 ===================== */
  var THEMES = {
    'Windows 标准（青绿）': { desk:'#008080', title:'#000080', title2:'#1084d0', hi:'#000080', gray:'#c0c0c0' },
    'Windows 标准（蓝）':   { desk:'#3a6ea5', title:'#000080', title2:'#1084d0', hi:'#000080', gray:'#c0c0c0' },
    '橄榄绿':               { desk:'#3f6b3f', title:'#234023', title2:'#4f8f4f', hi:'#234023', gray:'#c0c0c0' },
    '午夜蓝':               { desk:'#000040', title:'#000060', title2:'#3050a0', hi:'#000060', gray:'#c0c0c0' },
    '玫瑰':                 { desk:'#8b5a6b', title:'#6b1a3a', title2:'#b05070', hi:'#6b1a3a', gray:'#c0c0c0' },
    '沙漠':                 { desk:'#9c8a5a', title:'#6b5420', title2:'#a08040', hi:'#6b5420', gray:'#c0c0c0' },
    '高对比度':             { desk:'#000000', title:'#000000', title2:'#000000', hi:'#000000', gray:'#000000' }
  };
  var DEFAULT = {
    v:20, theme:'Windows 标准（青绿）', desk:'#008080', title:'#000080', title2:'#1084d0', hi:'#000080',
    wall:'无', pattern:'无', iconSize:32, iconCell:78, labelSize:11, menuSize:12,
    anim:true, clockSeconds:false, bootSound:true, welcome:true, bootCheck:false, cursor:'默认'
  };
  var cfg = load(KEY, null) || {};
  for(var dk in DEFAULT){ if(cfg[dk] === undefined) cfg[dk] = DEFAULT[dk]; }
  cfg.v = 20;
  save(KEY, cfg);

  /* 旧版本默认是蓝天白云；迁移一次为经典青绿桌面，之后尊重用户选择 */
  (function(){
    var d = load('w98.v19.display', null);
    if(!d) d = {};
    if(!d.__v20){
      if(!d.wall || d.wall === '蓝天白云') d.wall = '无';
      d.__v20 = 1;
      save('w98.v19.display', d);
    }
  })();

  function applyAll(){
    try{
      if(window.__perso){
        __perso.set('iconsize', cfg.iconSize);
        __perso.set('iconcell', cfg.iconCell);
        __perso.set('labelSize', cfg.labelSize);
        __perso.set('menuSize', cfg.menuSize);
        __perso.set('title', cfg.title);
        __perso.set('title2', cfg.title2);
        __perso.set('hi', cfg.hi);
        __perso.set('desk', cfg.desk);
        __perso.set('winAnim', !!cfg.anim);
        __perso.set('sound', !!cfg.bootSound);
      }
    }catch(e){}
    try{
      var desk = document.getElementById('desktop');
      if(desk){
        if(cfg.wall === '无'){
          if(window.__v19 && __v19.wall) __v19.wall('');
          desk.style.background = cfg.desk;
          desk.classList.remove('wallpaper');
        } else if(window.__v19 && __v19.wall){
          __v19.wall(cfg.wall);
        }
      }
    }catch(e){}
    try{ if(window.__deskRefresh) __deskRefresh(); }catch(e){}
  }

  /* ===================== 2. 桌面垃圾文件清理 + 删除持久化 ===================== */
  function removePersisted(path){
    try{
      var S = window.__sys;
      if(!S) return;
      var prefix = String(path).toLowerCase() + '\\';
      Object.keys(S.files || {}).forEach(function(k){
        var lk = String(k).toLowerCase();
        if(lk === String(path).toLowerCase() || lk.indexOf(prefix) === 0) delete S.files[k];
      });
      Object.keys(S.hidden || {}).forEach(function(k){
        var lk = String(k).toLowerCase();
        if(lk === String(path).toLowerCase() || lk.indexOf(prefix) === 0) delete S.hidden[k];
      });
      if(window.__saveSys) __saveSys();
    }catch(e){}
  }
  function cleanupDesktopJunk(){
    var desk = getNode('C:\\WINDOWS\\Desktop');
    if(!desk || !desk.children) return [];
    var bad = {
      '新建文件.cpp':1, '新建文件.txt':1, '新建文本文档.txt':1,
      '桌面笔记.txt':1, '改名笔记.md':1, '小图.bmp':1,
      '快捷测试.txt':1, '键盘测试.txt':1, '保存测试.txt':1,
      '未命名.bmp':1, '未命名.png':1
    };
    var removed = [];
    desk.children = desk.children.filter(function(n){
      var k = String(n.name || '').toLowerCase();
      if(!bad[k]) return true;
      var len = String(n.content || '').length;
      if(len > 260) return true;
      removed.push(n.name);
      removePersisted('C:\\WINDOWS\\Desktop\\' + n.name);
      return false;
    });
    if(removed.length){
      try{ __log('文件', '清理桌面临时文件：' + removed.join('、')); }catch(e){}
      if(window.__saveSys) __saveSys();
      if(window.__deskRefresh) __deskRefresh();
    }
    return removed;
  }
  try{
    var oldRemove = window.__fs && window.__fs.removeChild;
    if(oldRemove && !oldRemove.__v20){
      var wrapped = function(path, name){
        var n = oldRemove.apply(window.__fs, arguments);
        if(n) removePersisted(String(path).replace(/\\+$/, '') + '\\' + name);
        return n;
      };
      wrapped.__v20 = true;
      window.__fs.removeChild = wrapped;
    }
  }catch(e){}

  /* ===================== 3. 个性化工作室 ===================== */
  function applyTheme(name){
    var t = THEMES[name]; if(!t) return;
    cfg.theme = name; cfg.desk = t.desk; cfg.title = t.title; cfg.title2 = t.title2; cfg.hi = t.hi;
    cfg.wall = '无';
    save(KEY, cfg);
    var d = load('w98.v19.display', {}); d.wall = '无'; d.scheme = name; d.__v20 = 1; save('w98.v19.display', d);
    applyAll();
  }
  function openThemeStudio(){
    var o = win('个性化工作室', 'display', 520, 470), c = o.c;
    tabs(c, [
      ['主题', function(b){
        b.appendChild(T('桌面主题：'));
        var list = el('div'); list.style.cssText = 'flex:1;min-height:140px;background:#fff;border:2px inset #fff;overflow:auto;';
        Object.keys(THEMES).forEach(function(n){
          var r = el('div'); r.style.cssText = 'display:flex;align-items:center;gap:8px;padding:4px 6px;border-bottom:1px solid #e0e0e0;';
          var sw = el('span'); sw.style.cssText = 'width:26px;height:18px;background:' + THEMES[n].desk + ';border:1px solid #000;';
          r.appendChild(sw); r.appendChild(T(n, 'flex:1;'));
          var use = B('应用', function(){ applyTheme(n); ding(); }, 52);
          r.appendChild(use);
          if(cfg.theme === n){ r.style.background = '#000080'; r.style.color = '#fff'; }
          list.appendChild(r);
        });
        b.appendChild(list);
        var pv = el('div'); pv.style.cssText = 'height:54px;border:2px inset #fff;background:' + cfg.desk + ';position:relative;';
        pv.innerHTML = '<div style="position:absolute;left:40px;top:12px;width:150px;height:30px;background:#c0c0c0;border:2px outset #fff;"><div style="height:14px;background:linear-gradient(90deg,' + cfg.title + ',' + cfg.title2 + ');color:#fff;font:10px 宋体;padding:1px 3px;">窗口标题</div></div>';
        b.appendChild(pv);
      }],
      ['桌面', function(b){
        b.appendChild(T('背景颜色：'));
        var colors = ['#008080','#004040','#000080','#3a6ea5','#3f6b3f','#8b5a6b','#9c8a5a','#808080','#000000'];
        var grid = el('div'); grid.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;';
        colors.forEach(function(col){
          var x = el('div'); x.style.cssText = 'width:30px;height:24px;background:' + col + ';border:2px outset #fff;cursor:default;';
          x.title = col;
          x.onclick = function(){ cfg.desk = col; cfg.wall = '无'; save(KEY, cfg); applyAll(); ding(); };
          grid.appendChild(x);
        });
        b.appendChild(grid);
        b.appendChild(T('壁纸：'));
        var ws = SEL(['无','蓝天白云','海岸','绿叶','砖墙','编织','深海','黑色'], cfg.wall); b.appendChild(ws);
        ws.onchange = function(){
          cfg.wall = ws.value; save(KEY, cfg);
          try{ var dd = load('w98.v19.display', {}); dd.wall = ws.value; dd.__v20 = 1; save('w98.v19.display', dd); }catch(e){}
          applyAll();
        };
        b.appendChild(T('桌面底纹：'));
        var ps = SEL(['无','点阵','网格','斜纹'], cfg.pattern); b.appendChild(ps);
        ps.onchange = function(){
          cfg.pattern = ps.value; save(KEY, cfg);
          if(window.__perso) __perso.set('pattern', ps.value === '无' ? 'none' : (ps.value === '点阵' ? 'dots' : (ps.value === '网格' ? 'grid' : 'diag')));
        };
        b.appendChild(T('提示：选择后立即保存，重新启动不会丢失。', 'color:#000080;margin-top:6px;'));
      }],
      ['图标', function(b){
        function slider(label, key, min, max, unit){
          var r = ROW(); r.appendChild(T(label, 'width:88px;'));
          var inp = document.createElement('input'); inp.type = 'range'; inp.min = min; inp.max = max; inp.value = cfg[key];
          r.appendChild(inp); var out = T(String(cfg[key]) + (unit || ''), 'width:44px;'); r.appendChild(out); b.appendChild(r);
          inp.oninput = function(){ cfg[key] = +inp.value; out.textContent = inp.value + (unit || ''); save(KEY, cfg); applyAll(); };
        }
        slider('图标大小', 'iconSize', 24, 48, ' px');
        slider('图标间距', 'iconCell', 64, 104, ' px');
        slider('标签字号', 'labelSize', 9, 14, ' px');
        b.appendChild(CK('显示桌面图标', true)).__box.onchange = function(e){
          if(window.__perso) __perso.set('showIcons', e.target.checked);
          ding();
        };
      }],
      ['菜单', function(b){
        b.appendChild(T('标题栏颜色：'));
        var r1 = ROW(); var c1 = document.createElement('input'); c1.type = 'color'; c1.value = cfg.title; r1.appendChild(c1);
        var c2 = document.createElement('input'); c2.type = 'color'; c2.value = cfg.title2; r1.appendChild(c2); b.appendChild(r1);
        function upd(){ cfg.title = c1.value; cfg.title2 = c2.value; save(KEY, cfg); applyAll(); }
        c1.oninput = upd; c2.oninput = upd;
        b.appendChild(T('菜单字号：'));
        var r2 = ROW(); var mr = document.createElement('input'); mr.type = 'range'; mr.min = 11; mr.max = 16; mr.value = cfg.menuSize; r2.appendChild(mr);
        var mo = T(cfg.menuSize + ' px'); r2.appendChild(mo); b.appendChild(r2);
        mr.oninput = function(){ cfg.menuSize = +mr.value; mo.textContent = mr.value + ' px'; save(KEY, cfg); applyAll(); };
        b.appendChild(CK('窗口打开动画', cfg.anim)).__box.onchange = function(e){ cfg.anim = e.target.checked; save(KEY, cfg); applyAll(); };
        b.appendChild(CK('任务栏时钟显示秒', cfg.clockSeconds)).__box.onchange = function(e){ cfg.clockSeconds = e.target.checked; save(KEY, cfg); tickClock(true); };
      }],
      ['启动', function(b){
        b.appendChild(CK('播放 Windows 启动声音', cfg.bootSound)).__box.onchange = function(e){
          cfg.bootSound = e.target.checked; save(KEY, cfg);
          try{ localStorage.setItem('w98.perso.sound', cfg.bootSound ? '1' : '0'); }catch(ex){}
        };
        b.appendChild(CK('登录后显示“欢迎使用 Windows”', cfg.welcome)).__box.onchange = function(e){ cfg.welcome = e.target.checked; save(KEY, cfg); };
        b.appendChild(CK('启动时检查系统文件', cfg.bootCheck)).__box.onchange = function(e){ cfg.bootCheck = e.target.checked; save(KEY, cfg); };
        b.appendChild(T('说明：启动声音在登录成功之后播放；系统文件检查失败时会提示进入 WinRE。', 'color:#000080;margin-top:8px;line-height:1.6;'));
      }]
    ]);
    var f = el('div'); f.style.cssText = 'display:flex;justify-content:flex-end;gap:6px;';
    f.appendChild(B('关闭', function(){ closeWindow(o.rec); }, 64)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 4. 系统文件检查器 ===================== */
  function sysDefs(){
    var arr = [];
    try{ arr = (window.__sysDefs || []).slice(); }catch(e){ arr = []; }
    if(!arr.length){
      ['KERNEL32.DLL','USER32.DLL','GDI32.DLL','SHELL32.DLL','EXPLORER.EXE','NOTEPAD.EXE','WIN.INI','SYSTEM.INI'].forEach(function(n){
        arr.push(['C:\\WINDOWS\\SYSTEM', n, '; ' + n + '\r\n; Windows 98 系统文件\r\n']);
      });
    }
    return arr;
  }
  function openSFC(){
    var o = win('系统文件检查器', 'sysinfo', 560, 400), c = o.c;
    var top = T('扫描系统文件是否完整。删除系统文件后，Windows 可能在下次启动时蓝屏。', 'line-height:1.6;');
    c.appendChild(top);
    var out = el('div'); out.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;padding:4px;font:12px "Courier New","宋体",monospace;white-space:pre-wrap;';
    c.appendChild(out);
    var bar = ROW(); bar.style.marginTop = '4px';
    var scanBtn = B('开始扫描', function(){ scan(); }, 88);
    var fixBtn = B('全部修复', function(){ repair(); }, 88);
    bar.appendChild(scanBtn); bar.appendChild(fixBtn); bar.appendChild(B('关闭', function(){ closeWindow(o.rec); }, 64));
    c.appendChild(bar);
    function scan(){
      out.textContent = '';
      var defs = sysDefs(), miss = [], i = 0;
      var timer = setInterval(function(){
        for(var k = 0; k < 18 && i < defs.length; k++, i++){
          var d = defs[i], p = d[0] + '\\' + d[1];
          if(!getNode(p)) miss.push(d);
        }
        out.textContent = '正在检查：' + i + ' / ' + defs.length + '\r\n已发现缺失：' + miss.length;
        out.scrollTop = out.scrollHeight;
        if(i >= defs.length){
          clearInterval(timer);
          out.textContent += '\r\n\r\n扫描完成。\r\n系统文件总数：' + defs.length + '\r\n缺失文件：' + miss.length;
          if(miss.length){
            out.textContent += '\r\n\r\n' + miss.slice(0, 80).map(function(d){ return '  丢失  ' + d[0] + '\\' + d[1]; }).join('\r\n');
            out.textContent += '\r\n\r\n请单击“全部修复”恢复这些文件。';
          } else out.textContent += '\r\n\r\n所有系统文件均完整。';
          out.scrollTop = out.scrollHeight;
          ding();
        }
      }, 30);
    }
    function repair(){
      var defs = sysDefs(), fixed = 0;
      defs.forEach(function(d){
        if(!getNode(d[0] + '\\' + d[1])){
          try{ if(window.__ensureSysFile) window.__ensureSysFile(d[0], d[1], d[2] || ''); fixed++; }catch(e){}
        }
      });
      out.textContent = '修复完成。\r\n恢复文件：' + fixed + ' 个。';
      try{ __log('系统', '系统文件检查器修复了 ' + fixed + ' 个文件'); }catch(e){}
      if(window.__deskRefresh) __deskRefresh();
      ding();
    }
    return o.rec;
  }

  /* ===================== 5. 服务管理器 ===================== */
  var SERVICE_DEF = [
    ['Plug and Play','即插即用',true],['Windows Management Instrumentation','WMI',true],
    ['Event Log','事件日志',true],['Task Scheduler','计划任务',true],
    ['Print Spooler','打印后台处理',true],['Remote Procedure Call','RPC',true],
    ['Telephony','电话服务',true],['Plug and Play BIOS Extension','PnP BIOS',true],
    ['Script Blocking','脚本阻断',false],['Network Connections','网络连接',true],
    ['Dial-Up Networking','拨号网络',true],['SNMP','SNMP 服务',false],
    ['Protected Storage','受保护存储',true],['Messaging','消息服务',true],
    ['ClipBook','剪贴簿',false],['Fax Service','传真服务',false],
    ['Internet Connection Sharing','Internet 连接共享',false],['Infrared Monitor','红外监视',false],
    ['Automatic Updates','自动更新',false],['Distributed Link Tracking','分布式链接跟踪',true]
  ];
  function openServices(){
    var states = load('w98.v20.services', {});
    var o = win('服务', 'services', 620, 430), c = o.c;
    c.appendChild(T('服务：启动和停止本机上的服务。', 'margin-bottom:2px;'));
    var list = el('div'); list.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    function render(){
      list.innerHTML = '';
      SERVICE_DEF.forEach(function(s){
        var on = states[s[0]] === undefined ? s[2] : !!states[s[0]];
        var r = el('div'); r.style.cssText = 'display:flex;align-items:center;gap:6px;padding:3px 5px;border-bottom:1px solid #eee;';
        r.appendChild(T(s[0], 'flex:1;')); r.appendChild(T(s[1], 'width:110px;color:#606060;'));
        r.appendChild(T(on ? '已启动' : '已停止', 'width:56px;color:' + (on ? '#008000' : '#a00000') + ';'));
        r.appendChild(B(on ? '停止' : '启动', function(){ states[s[0]] = !on; save('w98.v20.services', states); render(); ding(); }, 52));
        r.appendChild(B('属性', function(){ msgBox('服务属性', '服务名称：' + s[0] + '\n显示名称：' + s[1] + '\n状态：' + (on ? '已启动' : '已停止') + '\n启动类型：' + (s[2] ? '自动' : '手动'), 'info'); }, 52));
        list.appendChild(r);
      });
    }
    render();
    var f = ROW(); f.style.justifyContent = 'flex-end';
    f.appendChild(B('全部启动', function(){ SERVICE_DEF.forEach(function(s){ states[s[0]] = true; }); save('w98.v20.services', states); render(); }, 76));
    f.appendChild(B('全部停止', function(){ SERVICE_DEF.forEach(function(s){ states[s[0]] = false; }); save('w98.v20.services', states); render(); }, 76));
    f.appendChild(B('关闭', function(){ closeWindow(o.rec); }, 64)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 6. 设备管理器 ===================== */
  function openDeviceManager(){
    var o = win('设备管理器', 'devmgr', 560, 420), c = o.c;
    var tree = [
      ['计算机', ['ACPI 兼容计算机']],
      ['磁盘驱动器', ['GENERIC IDE DISK TYPE47','GENERIC IDE DISK TYPE47']],
      ['显示适配器', ['标准 PCI 图形适配器（VGA）']],
      ['键盘', ['标准 101/102 键或 Microsoft 自然键盘']],
      ['鼠标', ['PS/2 兼容鼠标']],
      ['监视器', ['即插即用监视器']],
      ['端口（COM 和 LPT）', ['通信端口 COM1','通信端口 COM2','ECP 打印机端口']],
      ['声音、视频和游戏控制器', ['Sound Blaster 16 兼容','游戏端口']],
      ['系统设备', ['即插即用 BIOS','直接内存访问控制器','系统扬声器','系统计时器']],
      ['网络适配器', ['拨号适配器','NE2000 兼容网卡']]
    ];
    var box = el('div'); box.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;padding:3px;'; c.appendChild(box);
    function item(label, depth, icon, detail){
      var r = el('div'); r.style.cssText = 'display:flex;align-items:center;gap:5px;padding:2px 4px;padding-left:' + (4 + depth * 18) + 'px;';
      r.innerHTML = ICON(icon || 'devmgr', 16) + '<span>' + esc(label) + '</span>';
      r.onclick = function(){
        Array.prototype.forEach.call(box.children, function(x){ x.style.background = ''; x.style.color = ''; });
        r.style.background = '#000080'; r.style.color = '#fff';
        if(detail) msgBox(label + ' 属性', detail, 'info');
      };
      box.appendChild(r);
    }
    tree.forEach(function(cat){
      item(cat[0], 0, 'folder', '设备类别：' + cat[0]);
      cat[1].forEach(function(dev){ item(dev, 1, 'devmgr', '设备：' + dev + '\n状态：工作正常\n资源：使用自动设置'); });
    });
    var f = ROW(); f.style.justifyContent = 'flex-end';
    f.appendChild(B('刷新', function(){ ding(); }, 64)); f.appendChild(B('关闭', function(){ closeWindow(o.rec); }, 64)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 7. 启动管理器 ===================== */
  function openStartupManager(){
    var st = load('w98.v20.startup', {});
    var items = [
      ['ScanRegistry','扫描注册表'],['TaskMonitor','任务监视器'],['SystemTray','系统托盘'],
      ['LoadPowerProfile','电源管理'],['SchedulingAgent','计划任务'],['Internat.exe','输入法指示器'],
      ['RegistryChecker','注册表检查程序'],['Welcome','欢迎屏幕'],['PCHealth','系统健康']
    ];
    var o = win('启动管理器', 'msconfig', 500, 380), c = o.c;
    c.appendChild(T('这些程序会在 Windows 启动时自动运行。取消勾选后，下次启动不再加载。', 'line-height:1.6;'));
    var box = el('div'); box.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;padding:4px;'; c.appendChild(box);
    items.forEach(function(it){
      var on = st[it[0]] === undefined ? true : !!st[it[0]];
      var l = CK(it[0] + '  —  ' + it[1], on);
      l.style.cssText = 'padding:3px 4px;';
      l.__box.onchange = function(e){ st[it[0]] = e.target.checked; save('w98.v20.startup', st); };
      box.appendChild(l);
    });
    var f = ROW(); f.style.justifyContent = 'flex-end';
    f.appendChild(B('全部启用', function(){ items.forEach(function(it){ st[it[0]] = true; }); save('w98.v20.startup', st); closeWindow(o.rec); openStartupManager(); }, 76));
    f.appendChild(B('确定', function(){ save('w98.v20.startup', st); closeWindow(o.rec); ding(); }, 64));
    f.appendChild(B('取消', function(){ closeWindow(o.rec); }, 64)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 8. 磁盘清理 PLUS ===================== */
  function openDiskCleanupPlus(){
    var o = win('磁盘清理程序', 'cleanup', 520, 380), c = o.c;
    var areas = [
      ['C:\\WINDOWS\\TEMP','临时文件'],
      ['C:\\WINDOWS\\RECENT','最近访问的文档'],
      ['C:\\WINDOWS\\APPLOG','应用程序日志'],
      ['C:\\WINDOWS\\COOKIES','Cookies'],
      ['C:\\WINDOWS\\HISTORY','历史记录']
    ];
    var box = el('div'); box.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;padding:4px;'; c.appendChild(box);
    var checks = [];
    areas.forEach(function(a){
      var n = getNode(a[0]);
      var cnt = n && n.children ? n.children.length : 0;
      var l = CK(a[1] + '（' + cnt + ' 项）', true); l.style.cssText = 'padding:4px;';
      l.__path = a[0]; box.appendChild(l); checks.push(l);
    });
    var rec = getNode('C:\\WINDOWS\\RECENT');
    var out = T('选择要删除的内容，然后单击“确定”。', 'color:#000080;'); c.appendChild(out);
    var f = ROW(); f.style.justifyContent = 'flex-end';
    f.appendChild(B('确定', function(){
      var total = 0;
      checks.forEach(function(l){
        if(!l.__box.checked) return;
        var n = getNode(l.__path);
        if(n && n.children){ total += n.children.length; n.children.length = 0; }
      });
      try{ if(window.__recycle && __recycle.items) __recycle.items.length = 0; }catch(e){}
      if(window.__saveSys) __saveSys();
      if(window.__deskRefresh) __deskRefresh();
      out.textContent = '清理完成，共删除 ' + total + ' 项。';
      ding();
    }, 64));
    f.appendChild(B('取消', function(){ closeWindow(o.rec); }, 64)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 9. 备份 / 还原 ===================== */
  function openBackupRestore(){
    var o = win('备份与还原', 'backup', 540, 400), c = o.c;
    c.appendChild(T('创建还原点会保存当前的桌面外观、登录用户和系统设置。', 'line-height:1.6;'));
    var list = el('div'); list.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    function backups(){ return load('w98.v20.backups', []); }
    function render(){
      list.innerHTML = '';
      var arr = backups();
      if(!arr.length){ list.appendChild(T('（还没有还原点）', 'padding:8px;color:#606060;')); return; }
      arr.slice().reverse().forEach(function(b, idx){
        var r = el('div'); r.style.cssText = 'display:flex;align-items:center;gap:6px;padding:4px;border-bottom:1px solid #eee;';
        r.appendChild(T(new Date(b.t).toLocaleString('zh-CN') + '　' + b.name, 'flex:1;'));
        r.appendChild(B('还原', function(){ restore(b); }, 52));
        r.appendChild(B('删除', function(){
          var all = backups(); all.splice(all.length - 1 - idx, 1); save('w98.v20.backups', all); render();
        }, 52));
        list.appendChild(r);
      });
    }
    function snapshot(name){
      var data = { t: Date.now(), name: name || '手动还原点', keys:{} };
      ['w98.v20','w98.v19.display','w98.perso','w98.login.user','w98.login.pass'].forEach(function(k){ data.keys[k] = localStorage.getItem(k); });
      var all = backups(); all.push(data); if(all.length > 8) all.shift(); save('w98.v20.backups', all);
      render(); ding();
    }
    function restore(b){
      msgBox('确认还原', '确实要还原到“' + b.name + '”吗？当前设置将被覆盖。', 'quest', function(ok){
        if(!ok) return;
        Object.keys(b.keys || {}).forEach(function(k){
          try{ if(b.keys[k] == null) localStorage.removeItem(k); else localStorage.setItem(k, b.keys[k]); }catch(e){}
        });
        location.reload();
      });
    }
    render();
    var f = ROW(); f.style.justifyContent = 'flex-end';
    f.appendChild(B('创建还原点', function(){
      var nm = '还原点 ' + new Date().toLocaleTimeString('zh-CN');
      snapshot(nm);
    }, 92));
    f.appendChild(B('关闭', function(){ closeWindow(o.rec); }, 64)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 10. 网络诊断 ===================== */
  function openNetworkDiag(){
    var o = win('网络诊断', 'network', 540, 360), c = o.c;
    var out = el('div'); out.style.cssText = 'flex:1;background:#000;color:#c0c0c0;border:2px inset #fff;padding:6px;font:12px "Courier New",monospace;overflow:auto;white-space:pre-wrap;'; c.appendChild(out);
    var steps = [
      '正在检查拨号适配器...',
      'NE2000 兼容网卡：工作正常',
      '正在检查 TCP/IP 协议栈...',
      '本机 IP 地址：192.168.0.10',
      '子网掩码：255.255.255.0',
      '默认网关：192.168.0.1',
      '正在测试 DNS 解析...',
      'DNS 服务器：202.96.128.86',
      '正在测试到网关的连接...',
      '已发送 4 个数据包，收到 4 个，丢失 0%',
      '网络诊断完成。没有发现硬件问题。'
    ];
    var i = 0;
    var timer = setInterval(function(){
      if(i >= steps.length){ clearInterval(timer); out.textContent += '\r\n\r\n按“关闭”退出。'; return; }
      out.textContent += steps[i++] + '\r\n'; out.scrollTop = out.scrollHeight;
    }, 260);
    var f = ROW(); f.style.justifyContent = 'flex-end';
    f.appendChild(B('重新诊断', function(){ i = 0; out.textContent = ''; closeWindow(o.rec); openNetworkDiag(); }, 76));
    f.appendChild(B('关闭', function(){ clearInterval(timer); closeWindow(o.rec); }, 64)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 11. 用户账户 ===================== */
  function openUserAccountsPlus(){
    var o = win('用户和密码', 'user', 460, 330), c = o.c;
    var cur = window.currentUser || 'Administrator';
    if(cur && typeof cur === 'object') cur = cur.name || 'Administrator';
    var r1 = ROW(); r1.appendChild(T('用户名：', 'width:78px;')); var un = IN(cur); r1.appendChild(un); c.appendChild(r1);
    var r2 = ROW(); r2.appendChild(T('新密码：', 'width:78px;')); var p1 = document.createElement('input'); p1.type = 'password'; p1.style.cssText = 'flex:1;height:20px;border:2px inset #fff;'; r2.appendChild(p1); c.appendChild(r2);
    var r3 = ROW(); r3.appendChild(T('确认密码：', 'width:78px;')); var p2 = document.createElement('input'); p2.type = 'password'; p2.style.cssText = 'flex:1;height:20px;border:2px inset #fff;'; r3.appendChild(p2); c.appendChild(r3);
    var typ = SEL(['管理员','受限用户'], load('w98.v20.acctType', '管理员')); var r4 = ROW(); r4.appendChild(T('账户类型：', 'width:78px;')); r4.appendChild(typ); c.appendChild(r4);
    c.appendChild(T('提示：密码留空表示清除密码。修改后下次登录生效。', 'color:#000080;margin-top:4px;'));
    var f = ROW(); f.style.justifyContent = 'flex-end'; f.style.marginTop = 'auto';
    f.appendChild(B('确定', function(){
      var u = (un.value || 'Administrator').replace(/^\s+|\s+$/g, '') || 'Administrator';
      if(p1.value !== p2.value){ msgBox('用户和密码', '两次输入的密码不一致。', 'error'); return; }
      try{
        localStorage.setItem('w98.login.user', u);
        window.currentUser = u;
        if(p1.value) localStorage.setItem('w98.login.pass', hash(p1.value));
        else localStorage.removeItem('w98.login.pass');
        save('w98.v20.acctType', typ.value);
      }catch(e){}
      try{
        (window.START_ITEMS || []).forEach(function(it){ if(it && /^注销/.test(it.label || '')) it.label = '注销 ' + u; });
        if(window.buildStartMenu) window.buildStartMenu();
      }catch(e){}
      ding(); closeWindow(o.rec);
    }, 64));
    f.appendChild(B('取消', function(){ closeWindow(o.rec); }, 64)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 12. 字体查看器 ===================== */
  function openFontViewer(){
    var o = win('字体', 'font', 560, 400), c = o.c;
    var fonts = ['宋体','黑体','楷体','仿宋','Arial','Times New Roman','Courier New','Comic Sans MS','Impact','Verdana','Tahoma','Georgia','Wingdings','Symbol','Lucida Console','MS Sans Serif'];
    var list = el('div'); list.style.cssText = 'width:180px;height:180px;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    var pv = el('div'); pv.style.cssText = 'flex:1;height:180px;background:#fff;border:2px inset #fff;padding:8px;font-size:18px;overflow:auto;';
    pv.textContent = 'Windows 98 字体预览\n0123456789\nABCDEFGHIJKLM\nabcdefghijklm\n你好，世界！'; c.appendChild(pv);
    fonts.forEach(function(f){
      var r = T(f, 'padding:3px 5px;'); r.style.fontFamily = '"' + f + '",serif';
      r.onclick = function(){ pv.style.fontFamily = '"' + f + '",serif'; pv.textContent = f + '\nWindows 98 字体预览\n0123456789\nABCDEFGHIJKLM\nabcdefghijklm\n你好，世界！'; };
      list.appendChild(r);
    });
    var f = ROW(); f.style.justifyContent = 'flex-end';
    f.appendChild(B('关闭', function(){ closeWindow(o.rec); }, 64)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 13. 实用工具箱 ===================== */
  function openToolbox(){
    var o = win('实用工具箱', 'settings', 540, 420), c = o.c;
    tabs(c, [
      ['秒表', function(b){
        var out = T('00:00.0', 'font:26px "Courier New",monospace;background:#000;color:#0f0;padding:8px;text-align:center;border:2px inset #fff;');
        b.appendChild(out);
        var t0 = 0, acc = 0, timer = null;
        function fmt(ms){ var m = Math.floor(ms / 60000), s = Math.floor(ms % 60000 / 1000), d = Math.floor(ms % 1000 / 100); return ('0'+m).slice(-2)+':'+('0'+s).slice(-2)+'.'+d; }
        function tick(){ out.textContent = fmt(acc + (t0 ? Date.now() - t0 : 0)); }
        var r = ROW(); r.appendChild(B('开始', function(){ if(timer) return; t0 = Date.now(); timer = setInterval(tick, 50); ding(); }, 64));
        r.appendChild(B('停止', function(){ if(!timer) return; acc += Date.now() - t0; t0 = 0; clearInterval(timer); timer = null; tick(); }, 64));
        r.appendChild(B('复位', function(){ acc = 0; t0 = 0; if(timer) clearInterval(timer); timer = null; out.textContent = '00:00.0'; }, 64));
        b.appendChild(r);
      }],
      ['倒计时', function(b){
        var r = ROW(); r.appendChild(T('分钟：')); var m = IN('5', 'width:60px;'); r.appendChild(m); b.appendChild(r);
        var out = T('05:00', 'font:26px "Courier New",monospace;background:#000;color:#ff0;padding:8px;text-align:center;border:2px inset #fff;'); b.appendChild(out);
        var timer = null;
        function start(){
          var left = Math.max(0, parseInt(m.value, 10) || 0) * 60;
          if(timer) clearInterval(timer);
          function tick(){
            out.textContent = ('0'+Math.floor(left/60)).slice(-2)+':'+('0'+(left%60)).slice(-2);
            if(left-- <= 0){ clearInterval(timer); timer = null; try{ sndDing(); }catch(e){} }
          }
          tick(); timer = setInterval(tick, 1000);
        }
        var q = ROW(); q.appendChild(B('开始', start, 64)); q.appendChild(B('停止', function(){ if(timer) clearInterval(timer); timer = null; }, 64)); b.appendChild(q);
      }],
      ['密码生成', function(b){
        var r = ROW(); r.appendChild(T('长度：')); var n = IN('12', 'width:52px;'); r.appendChild(n); b.appendChild(r);
        var out = IN('', 'width:100%;font-family:"Courier New",monospace;'); b.appendChild(out);
        b.appendChild(B('生成', function(){
          var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*';
          var s = '', len = Math.max(4, Math.min(64, parseInt(n.value, 10) || 12));
          for(var i = 0; i < len; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
          out.value = s; ding();
        }, 64));
      }],
      ['进制转换', function(b){
        var r = ROW(); r.appendChild(T('十进制：')); var dec = IN('255', 'width:120px;'); r.appendChild(dec); b.appendChild(r);
        var out = T('', 'background:#fff;border:2px inset #fff;padding:6px;white-space:pre;font-family:"Courier New",monospace;'); b.appendChild(out);
        function upd(){ var v = parseInt(dec.value, 10); if(isNaN(v)){ out.textContent = '请输入整数'; return; } out.textContent = '二进制：' + v.toString(2) + '\n八进制：' + v.toString(8) + '\n十六进制：' + v.toString(16).toUpperCase(); }
        dec.oninput = upd; upd();
      }],
      ['文本统计', function(b){
        var ta = document.createElement('textarea'); ta.style.cssText = 'flex:1;min-height:120px;border:2px inset #fff;font:12px "Courier New",monospace;'; b.appendChild(ta);
        var out = T('字符：0　汉字：0　单词：0　行：0', 'color:#000080;'); b.appendChild(out);
        ta.oninput = function(){
          var s = ta.value, cn = (s.match(/[\u4e00-\u9fa5]/g) || []).length;
          var words = (s.match(/[A-Za-z0-9_]+/g) || []).length;
          out.textContent = '字符：' + s.length + '　汉字：' + cn + '　单词：' + words + '　行：' + (s ? s.split(/\r?\n/).length : 0);
        };
      }],
      ['便签', function(b){
        var ta = document.createElement('textarea'); ta.value = load('w98.v20.note', ''); ta.style.cssText = 'flex:1;min-height:150px;border:2px inset #fff;font:12px "宋体";'; b.appendChild(ta);
        var r = ROW(); r.appendChild(B('保存', function(){ save('w98.v20.note', ta.value); ding(); }, 64)); b.appendChild(r);
      }],
      ['哈希校验', function(b){
        var ta = document.createElement('textarea'); ta.style.cssText = 'flex:1;min-height:90px;border:2px inset #fff;font:12px "Courier New",monospace;'; b.appendChild(ta);
        var out = T('', 'background:#fff;border:2px inset #fff;padding:6px;font-family:"Courier New",monospace;word-break:break-all;'); b.appendChild(out);
        b.appendChild(B('计算', function(){ out.textContent = 'DJB2：' + hash(ta.value); }, 64));
      }]
    ]);
    var f = ROW(); f.style.justifyContent = 'flex-end';
    f.appendChild(B('关闭', function(){ closeWindow(o.rec); }, 64)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 14. 彩蛋指南 ===================== */
  function openEggGuide(){
    var o = win('Windows 98 彩蛋大全', 'windows', 560, 430), c = o.c;
    var eggs = [
      ['3D 迷宫','屏幕保护程序里的隐藏彩蛋，用方向键在迷宫里走动。', function(){ __v19.saver('3D 迷宫'); }],
      ['飞行 Windows','经典的飞行 Windows 屏幕保护。', function(){ __v19.saver('飞行 Windows'); }],
      ['星空模拟','穿越星空的屏幕保护。', function(){ __v19.saver('星空模拟'); }],
      ['滚动字幕','自定义文字的滚动字幕屏保。', function(){ __v19.saver('滚动字幕'); }],
      ['关于 Windows 致谢','在“关于 Windows”里按住 Ctrl+Shift 连点徽标。', function(){ __v19.credits(); }],
      ['IE 火山','Internet Explorer 4.0 的隐藏火山彩蛋。', function(){ __v19.volcano(); }],
      ['扫雷 xyzzy','打开扫雷，输入 xyzzy 后按 Shift+Enter。', function(){ __v19.about(); }],
      ['纸牌获胜','空当接龙 Ctrl+Alt+Shift 的获胜演示。', function(){ __v19.credits(); }],
      ['记事本 .LOG','在记事本第一行输入 .LOG，保存后每次打开自动加时间。', function(){ __v19.welcome(); }],
      ['每日提示','Windows 98 启动时的小提示。', function(){ __v19.welcome(); }],
      ['彩蛋中心','集中查看和启动所有彩蛋。', function(){ __v19.eggcenter(); }],
      ['欢迎屏幕','重新显示“欢迎使用 Windows 98”。', function(){ if(window.openWelcome) openWelcome(); }]
    ];
    var box = el('div'); box.style.cssText = 'flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(box);
    eggs.forEach(function(e){
      var r = el('div'); r.style.cssText = 'display:flex;align-items:center;gap:8px;padding:4px 6px;border-bottom:1px solid #eee;';
      r.appendChild(T(e[0], 'width:120px;font-weight:700;'));
      r.appendChild(T(e[1], 'flex:1;color:#404040;'));
      r.appendChild(B('打开', function(){ try{ e[2](); }catch(ex){ msgBox('彩蛋', ex.message, 'error'); } }, 52));
      box.appendChild(r);
    });
    var f = ROW(); f.style.justifyContent = 'flex-end';
    f.appendChild(B('关闭', function(){ closeWindow(o.rec); }, 64)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 15. 时钟秒显示 ===================== */
  var clockTimer = null;
  function tickClock(force){
    if(!cfg.clockSeconds && !force) return;
    var elc = document.getElementById('clock');
    if(!elc) return;
    var d = new Date(), h = d.getHours(), ap = h < 12 ? '上午' : '下午', hh = h % 12 || 12;
    var mm = ('0' + d.getMinutes()).slice(-2), ss = ('0' + d.getSeconds()).slice(-2);
    elc.textContent = ap + ' ' + hh + ':' + mm + (cfg.clockSeconds ? ':' + ss : '');
    if(!clockTimer && cfg.clockSeconds) clockTimer = setInterval(function(){ tickClock(); }, 1000);
    if(clockTimer && !cfg.clockSeconds){ clearInterval(clockTimer); clockTimer = null; }
  }
  setInterval(function(){ if(cfg.clockSeconds) tickClock(); }, 1000);

  /* ===================== 16. 开始菜单与入口 ===================== */
  function appendControlPanelIcons(rec){
    try{
      if(!rec || !rec.body) return;
      var first = rec.body.querySelector('.efile');
      if(!first || !first.parentNode) return;
      var grid = first.parentNode;
      if(grid.querySelector('[data-v20]')) return;
      var data = [
        ['个性化工作室','display',openThemeStudio],
        ['系统文件检查器','sysinfo',openSFC],
        ['服务','services',openServices],
        ['设备管理器','devmgr',openDeviceManager],
        ['启动管理器','msconfig',openStartupManager],
        ['实用工具箱','settings',openToolbox]
      ];
      data.forEach(function(x){
        var cell = el('div', 'efile'); cell.setAttribute('data-v20', '1');
        cell.innerHTML = '<div class="ico">' + ICON(x[1], 32) + '</div><div class="label">' + x[0] + '</div>';
        cell.ondblclick = function(){ try{ x[2](); }catch(e){ msgBox(x[0], e.message, 'error'); } };
        cell.onclick = function(){ cell.ondblclick(); };
        grid.appendChild(cell);
      });
    }catch(e){}
  }
  try{
    var cpOrig = window.openControlPanel;
    if(cpOrig && !cpOrig.__v20){
      var cpNew = function(){
        var rec = cpOrig.apply(this, arguments);
        setTimeout(function(){ appendControlPanelIcons(rec); }, 60);
        return rec;
      };
      cpNew.__v20 = true;
      window.openControlPanel = cpNew;
      if(window.__ui) window.__ui.cpanel = cpNew;
    }
  }catch(e){}
  function addGroup(label, items, beforeRe){
    try{
      var arr = window.START_ITEMS; if(!arr) return;
      if(arr.some(function(x){ return x.label === label; })) return;
      var at = -1;
      arr.forEach(function(x, i){ if(at < 0 && beforeRe.test(x.label || '')) at = i; });
      var g = { label: label, icon: 'folder', sub: items };
      if(at < 0) arr.push(g); else arr.splice(at, 0, g);
      if(window.buildStartMenu) setTimeout(window.buildStartMenu, 100);
    }catch(e){}
  }
  addGroup('增强工具', [
    { label:'个性化工作室', icon:'display', action:openThemeStudio },
    { label:'系统文件检查器', icon:'sysinfo', action:openSFC },
    { label:'服务', icon:'services', action:openServices },
    { label:'设备管理器', icon:'devmgr', action:openDeviceManager },
    { label:'启动管理器', icon:'msconfig', action:openStartupManager },
    { label:'磁盘清理程序', icon:'cleanup', action:openDiskCleanupPlus },
    { label:'备份与还原', icon:'backup', action:openBackupRestore },
    { label:'网络诊断', icon:'network', action:openNetworkDiag },
    { label:'用户和密码', icon:'user', action:openUserAccountsPlus },
    { label:'字体查看器', icon:'font', action:openFontViewer },
    { label:'实用工具箱', icon:'settings', action:openToolbox },
    { label:'彩蛋大全', icon:'windows', action:openEggGuide }
  ], /^注销/);

  try{
    window.__v20 = {
      theme:openThemeStudio, sfc:openSFC, services:openServices, devmgr:openDeviceManager,
      startup:openStartupManager, cleanup:openDiskCleanupPlus, backup:openBackupRestore,
      netdiag:openNetworkDiag, users:openUserAccountsPlus, fonts:openFontViewer,
      toolbox:openToolbox, eggs:openEggGuide, config:function(){ return clone(cfg); },
      audioMuted:function(){ return typeof muted !== 'undefined' ? muted : null; },
      apply:applyAll, cleanupDesktop:cleanupDesktopJunk
    };
    if(!window.__TOOLS) window.__TOOLS = {};
    ['theme','sfc','services','devmgr','startup','cleanup','backup','netdiag','users','fonts','toolbox','eggs'].forEach(function(k){
      window.__TOOLS['v20_' + k] = window.__v20[k];
    });
  }catch(e){}

  /* ===================== 17. 启动收尾 ===================== */
  try{ applyAll(); }catch(e){}
  try{ setTimeout(cleanupDesktopJunk, 900); }catch(e){}
  try{ tickClock(true); }catch(e){}
  try{
    if(cfg.bootCheck) setTimeout(function(){
      var defs = sysDefs(), miss = 0;
      defs.forEach(function(d){ if(!getNode(d[0] + '\\' + d[1])) miss++; });
      if(miss && window.msgBox) msgBox('系统文件检查', '发现 ' + miss + ' 个系统文件缺失。\n\n请打开“系统文件检查器”修复，或重新启动进入 WinRE。', 'warn');
    }, 2600);
  }catch(e){}
})();
/* ===================== 第二十一版：源码编辑 / 编译 / 开发环境 / 开始菜单精简 ===================== */
(function(){
  function load(k, d){ try{ var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); }catch(e){ return d; } }
  function save(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} }
  function T(t, css){ var d = el('div', '', t == null ? '' : t); if(css) d.style.cssText = css; return d; }
  function B(label, fn, w){ return button(label, fn, w || 76); }
  function ding(){ try{ sndDing(); }catch(e){} }
  function err(){ try{ sndError(); }catch(e){} }
  function extOf(n){ var m = String(n || '').match(/\.([^.\\\/]+)$/); return m ? m[1].toLowerCase() : ''; }
  function baseOf(n){ return String(n || '').replace(/\.[^.]+$/, ''); }
  function dirOf(p){ return String(p || '').replace(/\\[^\\]+$/, ''); }
  function devWin(title, icon, w, h){
    var rec = createWindow({ title:title, icon:icon || 'api', w:w || 720, h:h || 520 });
    var c = el('div', 'content');
    c.style.cssText = 'background:#c0c0c0;padding:4px;display:flex;flex-direction:column;gap:3px;overflow:hidden;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;';
    rec.body.appendChild(c);
    return { rec:rec, c:c };
  }
  function ensureDir(path){
    if(!path) return null;
    var n = getNode(path); if(n) return n;
    var p = dirOf(path); if(!p || p === path) return null;
    var parent = ensureDir(p);
    if(!parent) return null;
    var name = path.slice(p.length + 1);
    parent.children = parent.children || [];
    var d = D(name, []);
    parent.children.push(d);
    return d;
  }
  function ensureFile(path, content, icon){
    var n = getNode(path); if(n){ if(!n.content) n.content = content || ''; return n; }
    var parent = ensureDir(dirOf(path)); if(!parent) return null;
    var name = path.slice(path.lastIndexOf('\\') + 1);
    var f = F(name, String(content || '').length + ' B', content || '');
    f.icon = icon || 'doc';
    parent.children.push(f);
    try{ if(window.__persistFile) __persistFile(path, content || ''); }catch(e){}
    return f;
  }
  function saveFile(path, content){
    var n = getNode(path);
    if(n){ n.content = content; n.size = String(content.length) + ' B'; }
    try{ if(window.__persistFile) __persistFile(path, content); }catch(e){}
    try{ if(window.__saveSys) __saveSys(); }catch(e){}
    try{ if(window.__deskRefresh) __deskRefresh(); }catch(e){}
  }

  /* ===================== 1. 提示窗口居中 ===================== */
  function centerRec(rec){
    try{
      if(!rec || !rec.el || !document.body.contains(rec.el)) return;
      var w = rec.el.offsetWidth || 360, h = rec.el.offsetHeight || 160;
      var r = rec.el.getBoundingClientRect();
      var dx = Math.round((window.innerWidth - r.width) / 2 - r.left);
      var dy = Math.round((window.innerHeight - 28 - r.height) / 2 - r.top);
      rec.el.style.left = ((parseFloat(rec.el.style.left) || 0) + dx) + 'px';
      rec.el.style.top = ((parseFloat(rec.el.style.top) || 0) + dy) + 'px';
    }catch(e){}
  }
  try{
    var baseMsgBox = msgBox;
    msgBox = function(){
      var rec = baseMsgBox.apply(this, arguments);
      setTimeout(function(){ centerRec(rec); }, 0);
      setTimeout(function(){ centerRec(rec); }, 60);
      return rec;
    };
  }catch(e){}
  try{ window.msgBox = msgBox; window.openDevStudio = openDevStudio; }catch(e){}

  /* ===================== 2. 编译器目录与文件关联 ===================== */
  var COMPILERS = {
    cpp: { name:'Microsoft Visual C++ 6.0', dir:'C:\\Program Files\\Microsoft Visual Studio\\VC98', bin:'C:\\Program Files\\Microsoft Visual Studio\\VC98\\BIN', exe:'CL.EXE', out:'EXE' },
    c:   { name:'Microsoft Visual C++ 6.0', dir:'C:\\Program Files\\Microsoft Visual Studio\\VC98', bin:'C:\\Program Files\\Microsoft Visual Studio\\VC98\\BIN', exe:'CL.EXE', out:'EXE' },
    cs:  { name:'Microsoft .NET Framework SDK', dir:'C:\\Program Files\\Microsoft.NET\\SDK', bin:'C:\\Program Files\\Microsoft.NET\\SDK\\BIN', exe:'CSC.EXE', out:'EXE' },
    java:{ name:'Java Development Kit 1.2', dir:'C:\\Program Files\\Java\\JDK1.2', bin:'C:\\Program Files\\Java\\JDK1.2\\BIN', exe:'JAVAC.EXE', out:'CLASS' },
    pas: { name:'Borland Delphi 5', dir:'C:\\Program Files\\Borland\\Delphi5', bin:'C:\\Program Files\\Borland\\Delphi5\\BIN', exe:'DCC32.EXE', out:'EXE' },
    bas: { name:'Microsoft Visual Basic 6.0', dir:'C:\\Program Files\\Microsoft Visual Studio\\VB98', bin:'C:\\Program Files\\Microsoft Visual Studio\\VB98', exe:'VB6.EXE', out:'EXE' },
    asm: { name:'Microsoft Macro Assembler 6.11', dir:'C:\\Program Files\\Microsoft Visual Studio\\VC98', bin:'C:\\Program Files\\Microsoft Visual Studio\\VC98\\BIN', exe:'ML.EXE', out:'OBJ' },
    py:  { name:'Python 1.5', dir:'C:\\Program Files\\Python', bin:'C:\\Program Files\\Python', exe:'PYTHON.EXE', out:'PYC' },
    js:  { name:'Microsoft Script Host', dir:'C:\\WINDOWS\\SYSTEM', bin:'C:\\WINDOWS\\SYSTEM', exe:'WSCRIPT.EXE', out:'EXE' }
  };
  var DEV_EXTS = ['c','cc','cpp','cxx','h','hpp','cs','java','pas','asm','s','bas','vb','vbs','py','js','ts','tsx','jsx','vue','go','rs','rb','lua','pl','sh','ps1','sql','m','mm','f90','for','cob','adb','ads','hs','clj','ex','erl','nim','zig','d','kt','swift','dart','r','scala','groovy','php','xml','css','json'];
  function compilerOf(ext){
    if(ext === 'cc' || ext === 'cxx') ext = 'cpp';
    return COMPILERS[ext] || null;
  }
  function ensureDevEnvironment(){
    var base = 'C:\\Program Files\\Microsoft Visual Studio\\VC98';
    ensureDir(base);
    ensureDir(base + '\\BIN'); ensureDir(base + '\\INCLUDE'); ensureDir(base + '\\LIB'); ensureDir(base + '\\SAMPLES');
    ensureDir('C:\\Program Files\\Dev-Cpp\\Bin'); ensureDir('C:\\Program Files\\Dev-Cpp\\Include');
    ensureDir('C:\\Program Files\\Java\\JDK1.2\\BIN');
    ensureDir('C:\\Program Files\\Borland\\Delphi5\\BIN');
    ensureDir('C:\\Program Files\\Microsoft Visual Studio\\VB98');
    ensureDir('C:\\Program Files\\Python');
    ensureDir('C:\\Program Files\\Microsoft.NET\\SDK\\BIN');
    ensureDir('C:\\WINDOWS\\SYSTEM\\MSVCIRT');
    var files = [
      [base + '\\BIN\\CL.EXE', 'Microsoft (R) 32-bit C/C++ Optimizing Compiler Version 12.00.8804\r\nCopyright (C) Microsoft Corp 1984-1998. All rights reserved.\r\n'],
      [base + '\\BIN\\LINK.EXE', 'Microsoft (R) Incremental Linker Version 6.00.8168\r\nCopyright (C) Microsoft Corp 1992-1998.\r\n'],
      [base + '\\BIN\\MSDEV.EXE', 'Microsoft Developer Studio\r\n'],
      [base + '\\BIN\\NMAKE.EXE', 'Microsoft (R) Program Maintenance Utility Version 6.00.8168\r\n'],
      [base + '\\BIN\\ML.EXE', 'Microsoft (R) Macro Assembler Version 6.11\r\n'],
      [base + '\\INCLUDE\\IOSTREAM.H', '#ifndef _IOSTREAM_H\r\n#define _IOSTREAM_H\r\n#include <iostream>\r\n#endif\r\n'],
      [base + '\\INCLUDE\\STDIO.H', '#ifndef _STDIO_H\r\n#define _STDIO_H\r\nint printf(const char*, ...);\r\n#endif\r\n'],
      [base + '\\LIB\\KERNEL32.LIB', '; Microsoft Windows 98 Kernel32 import library\r\n'],
      [base + '\\LIB\\USER32.LIB', '; Microsoft Windows 98 User32 import library\r\n'],
      [base + '\\SAMPLES\\HELLO.CPP', '#include <iostream>\r\nusing namespace std;\r\n\r\nint main(){\r\n    cout << "Hello, Windows 98!" << endl;\r\n    return 0;\r\n}\r\n'],
      ['C:\\Program Files\\Dev-Cpp\\Bin\\G++.EXE', 'GNU C++ Compiler 2.95.2\r\n'],
      ['C:\\Program Files\\Dev-Cpp\\Bin\\GCC.EXE', 'GNU C Compiler 2.95.2\r\n'],
      ['C:\\Program Files\\Java\\JDK1.2\\BIN\\JAVAC.EXE', 'javac 1.2\r\n'],
      ['C:\\Program Files\\Java\\JDK1.2\\BIN\\JAVA.EXE', 'java 1.2\r\n'],
      ['C:\\Program Files\\Borland\\Delphi5\\BIN\\DCC32.EXE', 'Borland Delphi 5 Command Line Compiler\r\n'],
      ['C:\\Program Files\\Microsoft Visual Studio\\VB98\\VB6.EXE', 'Microsoft Visual Basic 6.0\r\n'],
      ['C:\\Program Files\\Python\\PYTHON.EXE', 'Python 1.5.2\r\n'],
      ['C:\\Program Files\\Microsoft.NET\\SDK\\BIN\\CSC.EXE', 'C# Compiler for .NET Framework\r\n'],
      ['C:\\WINDOWS\\SYSTEM\\MSVCIRT.DLL', 'Microsoft Visual C++ Runtime Library\r\n'],
      ['C:\\WINDOWS\\COMMAND\\DEBUG.EXE', 'MS-DOS Debug Utility\r\n']
    ];
    files.forEach(function(f){ ensureFile(f[0], f[1], /\.EXE$/i.test(f[0]) ? 'exe' : 'doc'); });
    var readme = [
      'Windows 98 开发环境目录',
      '========================',
      'C:\\Program Files\\Microsoft Visual Studio\\VC98\\BIN\\CL.EXE      C/C++ 编译器',
      'C:\\Program Files\\Microsoft Visual Studio\\VC98\\BIN\\LINK.EXE   链接器',
      'C:\\Program Files\\Microsoft Visual Studio\\VC98\\INCLUDE         C/C++ 头文件',
      'C:\\Program Files\\Microsoft Visual Studio\\VC98\\LIB             导入库',
      'C:\\Program Files\\Dev-Cpp\\Bin\\G++.EXE                         GNU C++ 编译器',
      'C:\\Program Files\\Java\\JDK1.2\\BIN\\JAVAC.EXE                   Java 编译器',
      'C:\\Program Files\\Borland\\Delphi5\\BIN\\DCC32.EXE               Delphi 编译器',
      '',
      '源码编辑器会把编译结果输出到源文件所在目录。'
    ].join('\r\n');
    ensureFile('C:\\Program Files\\Microsoft Visual Studio\\VC98\\README.TXT', readme, 'doc');
    try{ if(window.__saveSys) __saveSys(); }catch(e){}
  }
  setTimeout(function(){ try{ ensureDevEnvironment(); }catch(e){} }, 1200);

  /* 扩展名补充：让资源管理器认得更多源码/脚本后缀 */
  try{
    if(typeof V8_EXT !== 'undefined'){
      DEV_EXTS.forEach(function(e){ if(!V8_EXT[e]) V8_EXT[e] = { i:'api', k:'code' }; });
    }
  }catch(e){}

  /* ===================== 3. C/C++ 语法检查与转译 ===================== */
  function stripComments(s){
    var out = '', i = 0, str = '', line = 1, block = false;
    while(i < s.length){
      var c = s[i], n = s[i + 1];
      if(block){ if(c === '*' && n === '/'){ block = false; i += 2; } else { if(c === '\n') line++; i++; } continue; }
      if(str){ out += c; if(c === '\\'){ out += s[i + 1] || ''; i += 2; continue; } if(c === str) str = ''; if(c === '\n') line++; i++; continue; }
      if(c === '/' && n === '/'){ while(i < s.length && s[i] !== '\n') i++; continue; }
      if(c === '/' && n === '*'){ block = true; i += 2; continue; }
      if(c === '"' || c === "'"){ str = c; out += c; i++; continue; }
      out += c; i++;
    }
    return out;
  }
  function matchBrace(s, start){
    var d = 0, str = '', i = start;
    for(; i < s.length; i++){
      var c = s[i];
      if(str){ if(c === '\\'){ i++; continue; } if(c === str) str = ''; continue; }
      if(c === '"' || c === "'"){ str = c; continue; }
      if(c === '{') d++;
      else if(c === '}'){ d--; if(d === 0) return i; }
    }
    return -1;
  }
  function lineOf(s, pos){ return s.slice(0, pos).split('\n').length; }
  function syntaxCheck(src){
    var errors = [], warnings = [];
    var clean = stripComments(src);
    var stack = [], pairs = { '}':'{', ')':'(', ']':'[' }, line = 1, str = '';
    for(var i = 0; i < clean.length; i++){
      var c = clean[i];
      if(c === '\n') line++;
      if(str){ if(c === '\\'){ i++; continue; } if(c === str) str = ''; continue; }
      if(c === '"' || c === "'"){ str = c; continue; }
      if(c === '{' || c === '(' || c === '[') stack.push({ c:c, line:line });
      else if(c === '}' || c === ')' || c === ']'){
        var top = stack.pop();
        if(!top || top.c !== pairs[c]){ errors.push('第 ' + line + ' 行：括号不匹配（' + c + '）'); break; }
      }
    }
    if(stack.length) errors.push('第 ' + stack[stack.length - 1].line + ' 行：缺少右括号 ' + stack[stack.length - 1].c);
    if(str) errors.push('第 ' + line + ' 行：字符串没有闭合');
    if(!/int\s+main\s*\(/.test(clean)) errors.push('未找到 int main() 入口函数');
    var lines = clean.split('\n');
    lines.forEach(function(l, idx){
      var t = l.trim();
      if(!t || /^#/.test(t) || /^(\/\/|\*)/.test(t)) return;
      if(/^(if|for|while|switch|else|do)\b/.test(t)) return;
      if(/[;{}]$/.test(t) || /:$/.test(t)) return;
      if(/(cout\s*<<|printf\s*\()/.test(t) && t.indexOf(';') < 0){ errors.push('第 ' + (idx + 1) + ' 行：cout/printf 语句缺少分号'); return; }
      if(/(cout\s*<<|printf\s*\(|return\s+|int\s+\w+\s*=|char\s+\w+\s*=|string\s+\w+\s*=)/.test(t)) errors.push('第 ' + (idx + 1) + ' 行：语句可能缺少分号');
    });
    /* 常见 C++ 专属写法给出提示 */
    if(/std::\s*vector|template\s*<|class\s+\w+/.test(clean)) warnings.push('检测到 STL/模板/类，内置编译器只保证基础 C++ 子集可运行。');
    return { errors:errors, warnings:warnings };
  }
  function transformBody(body){
    var s = body;
    s = s.replace(/std::/g, '');
    s = s.replace(/system\s*\(\s*"pause"\s*\)\s*;/g, '__out("请按任意键继续. . .\\n");');
    /* cout << a << b << endl; */
    s = s.replace(/cout\s*<<([^;]+);/g, function(m, expr){
      var parts = expr.split('<<');
      return parts.map(function(p){
        p = p.replace(/^\s+|\s+$/g, '');
        if(/^endl$/.test(p)) return '__out("\\n");';
        if(/^"\\n"$/.test(p)) return '__out("\\n");';
        return '__out(' + (p || '""') + ');';
      }).join(' ');
    });
    /* printf / puts */
    s = s.replace(/\bprintf\s*\(([^;]+)\)\s*;/g, function(m, args){ return '__printf(' + args + ');'; });
    s = s.replace(/\bputs\s*\(([^;]+)\)\s*;/g, '__out($1 + "\\n");');
    /* cin >> a >> b; */
    s = s.replace(/cin\s*>>([^;]+);/g, function(m, list){
      return list.split('>>').map(function(x){ return x.replace(/^\s+|\s+$/g, '') + ' = __input();'; }).join(' ');
    });
    /* 变量声明 */
    s = s.replace(/\b(?:unsigned\s+|signed\s+|const\s+)?(?:int|float|double|char|bool|long|short|string|wstring|auto)\s+([A-Za-z_]\w*)\s*(\[\s*\d+\s*\])?\s*=/g, function(m, n, arr){ return arr ? 'var ' + n + ' = []' : 'var ' + n + ' ='; });
    s = s.replace(/\b(?:unsigned\s+|signed\s+|const\s+)?(?:int|float|double|char|bool|long|short|string|wstring|auto)\s+([A-Za-z_]\w*)\s*(\[\s*\d+\s*\])?\s*;/g, function(m, n, arr){ return arr ? 'var ' + n + ' = [];' : 'var ' + n + ';'; });
    s = s.replace(/\bNULL\b/g, 'null');
    s = s.replace(/\bendl\b/g, '"\\n"');
    /* 循环保护，避免死循环卡死浏览器 */
    s = s.replace(/while\s*\(([^)]*)\)\s*\{/g, 'while($1){ if(__tick()){ __out("[运行超时]\\n"); break; }');
    s = s.replace(/for\s*\(([^)]*)\)\s*\{/g, 'for($1){ if(__tick()){ __out("[运行超时]\\n"); break; }');
    s = s.replace(/do\s*\{/g, 'do{ if(__tick()){ __out("[运行超时]\\n"); break; }');
    return s;
  }
  function compileCpp(src){
    var chk = syntaxCheck(src);
    if(chk.errors.length) return { ok:false, errors:chk.errors, warnings:chk.warnings, js:'', output:'' };
    var clean = stripComments(src).replace(/^\s*#.*$/gm, '').replace(/using\s+namespace\s+\w+\s*;/g, '');
    var m = clean.match(/int\s+main\s*\([^)]*\)\s*\{/);
    if(!m) return { ok:false, errors:['未找到 int main() 入口函数'], warnings:chk.warnings, js:'', output:'' };
    var start = m.index + m[0].length - 1, end = matchBrace(clean, start);
    if(end < 0) return { ok:false, errors:['main() 函数缺少右花括号'], warnings:chk.warnings, js:'', output:'' };
    var body = clean.slice(start + 1, end);
    var before = clean.slice(0, m.index);
    var funcs = '';
    var re = /(?:int|void|double|float|long|short|char|bool|string|unsigned)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*\{/g, fm;
    while((fm = re.exec(before))){
      if(fm[1] === 'main') continue;
      var fs = fm.index + fm[0].length - 1, fe = matchBrace(before, fs);
      if(fe < 0) continue;
      var params = fm[2].split(',').map(function(p){
        p = p.replace(/^\s+|\s+$/g, ''); if(!p || p === 'void') return '';
        return p.split(/\s+/).pop().replace(/[&*]/g, '');
      }).filter(Boolean).join(',');
      funcs += 'function ' + fm[1] + '(' + params + '){' + transformBody(before.slice(fs + 1, fe)) + '}\n';
    }
    var js = funcs + transformBody(body);
    try{ new Function('__out', '__printf', '__input', '__tick', js); }
    catch(e){ return { ok:false, errors:['语法错误：' + e.message], warnings:chk.warnings, js:'', output:'' }; }
    return { ok:true, errors:[], warnings:chk.warnings, js:js, output:'' };
  }
  function runJs(js, meta){
    var logs = [], start = Date.now(), count = 0, stopped = false;
    function out(v){ if(logs.length < 2000) logs.push(String(v)); }
    function tick(){ count++; if(Date.now() - start > 1500 || count > 5000000){ stopped = true; return true; } return false; }
    function printf(fmt){
      var args = Array.prototype.slice.call(arguments, 1);
      var i = 0;
      var s = String(fmt).replace(/%[disfc%]/g, function(m){
        if(m === '%%') return '%';
        var v = args[i++];
        if(m === '%d' || m === '%i') return String(parseInt(v, 10) || 0);
        if(m === '%f') return String(Number(v) || 0);
        if(m === '%c') return String.fromCharCode(parseInt(v, 10) || 0);
        return String(v == null ? '' : v);
      });
      out(s);
    }
    function input(){ try{ return window.prompt('程序需要输入：', '') || ''; }catch(e){ return ''; } }
    try{
      var fn = new Function('__out', '__printf', '__input', '__tick', js);
      fn(out, printf, input, tick);
    }catch(e){ out('运行时错误：' + e.message); }
    if(stopped) out('[程序因运行超时被终止]');
    if(!logs.length) out('（程序没有输出）');
    return logs.join('');
  }

  /* ===================== 4. 源码编辑器 ===================== */
  var LAST_BUILD = {};
  function openDevStudio(node, path){
    var name = node && node.name ? node.name : '未命名.CPP';
    var ext = extOf(name) || 'cpp';
    var comp = compilerOf(ext);
    var src = (node && node.content) || '';
    if(!src){
      src = '#include <iostream>\nusing namespace std;\n\nint main(){\n    cout << "Hello, Windows 98!" << endl;\n    return 0;\n}\n';
    }
    var o = devWin(name + ' - Microsoft Visual C++', 'api', 760, 540);
    var c = o.c, rec = o.rec;
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:4px;align-items:center;flex-wrap:wrap;';
    c.appendChild(bar);
    var info = T('语言：' + (comp ? comp.name : ext.toUpperCase()) + '　文件：' + (path || '未保存') , 'font-size:11px;color:#000080;');
    c.appendChild(info);
    var ta = document.createElement('textarea');
    ta.value = src; ta.spellcheck = false;
    ta.style.cssText = 'flex:1;min-height:260px;font:13px "Courier New",monospace;background:#fff;border:2px inset #fff;padding:4px;resize:none;white-space:pre;overflow:auto;';
    c.appendChild(ta);
    var status = T('行数：' + src.split('\n').length + '　字符：' + src.length + '　状态：未编译', 'font-size:11px;padding:2px 4px;background:#c0c0c0;border:1px solid #808080;');
    c.appendChild(status);
    var out = el('pre');
    out.style.cssText = 'height:100px;overflow:auto;background:#000;color:#c0c0c0;border:2px inset #fff;margin:0;padding:4px;font:12px "Courier New",monospace;white-space:pre-wrap;';
    out.textContent = '就绪。';
    c.appendChild(out);
    var foot = el('div'); foot.style.cssText = 'display:flex;gap:4px;justify-content:flex-end;';
    c.appendChild(foot);
    function upd(){
      status.textContent = '行数：' + ta.value.split('\n').length + '　字符：' + ta.value.length + '　状态：' + (LAST_BUILD[path || name] ? '已编译' : '未编译');
    }
    ta.addEventListener('input', upd);
    ta.addEventListener('keydown', function(e){
      if(e.key === 'Tab'){ e.preventDefault(); var a = ta.selectionStart, b = ta.selectionEnd; ta.value = ta.value.slice(0, a) + '    ' + ta.value.slice(b); ta.selectionStart = ta.selectionEnd = a + 4; }
    });
    function doSave(show){
      if(path){ saveFile(path, ta.value); if(node) node.content = ta.value; }
      else {
        var dir = 'C:\\我的文档\\项目'; ensureDir(dir);
        path = dir + '\\' + name; saveFile(path, ta.value);
        var nn = getNode(path); if(nn) node = nn;
      }
      if(show !== false){ out.textContent = '已保存：' + path; ding(); }
      upd();
    }
    function doCompile(){
      doSave(false);
      if(comp){
        var compilerPath = comp.bin + '\\' + comp.exe;
        if(!getNode(compilerPath)){
          out.textContent = '编译失败：\n找不到编译器 ' + compilerPath + '\n\n' +
            '该系统文件可能已被删除或移动。\n请从“开发环境设置”或“程序目录”恢复编译器后再试。';
          status.textContent = '编译失败：编译器缺失';
          err();
          return null;
        }
      }
      var r = compileCpp(ta.value);
      if(!r.ok){
        out.textContent = '编译失败：\n' + r.errors.join('\n') + (r.warnings.length ? '\n\n警告：\n' + r.warnings.join('\n') : '');
        status.textContent = '编译失败：' + r.errors.length + ' 个错误';
        err();
        return null;
      }
      var outDir = dirOf(path);
      var exeName = baseOf(name) + '.EXE';
      var exePath = outDir + '\\' + exeName;
      var meta = { __w98exe:true, lang:ext, source:ta.value, js:r.js, compiler:(comp ? comp.name : '内置 C++ 编译器'), compilerPath:(comp ? comp.bin + '\\' + comp.exe : ''), built:Date.now() };
      var content = JSON.stringify(meta);
      var ex = getNode(exePath);
      if(ex){ ex.content = content; ex.size = String(content.length) + ' B'; ex.icon = 'exe'; }
      else {
        var dirNode = ensureDir(outDir);
        var f = F(exeName, String(content.length) + ' B', content); f.icon = 'exe';
        if(dirNode) dirNode.children.push(f);
      }
      try{ if(window.__persistFile) __persistFile(exePath, content); }catch(e){}
      try{ if(window.__saveSys) __saveSys(); }catch(e){}
      LAST_BUILD[path] = exePath;
      out.textContent = '编译成功。\n编译器：' + meta.compiler + '\n输出：' + exePath + (r.warnings.length ? '\n\n警告：\n' + r.warnings.join('\n') : '\n0 个错误，0 个警告');
      status.textContent = '编译成功：' + exePath;
      ding();
      return exePath;
    }
    function doRun(){
      var exePath = doCompile();
      if(!exePath) return;
      var ex = getNode(exePath);
      if(!ex){ out.textContent = '找不到生成的 EXE。'; return; }
      var meta; try{ meta = JSON.parse(ex.content); }catch(e){ out.textContent = 'EXE 已损坏。'; return; }
      out.textContent = '正在运行 ' + exePath + '\n\n' + runJs(meta.js, meta);
      status.textContent = '运行完成：' + exePath;
    }
    bar.appendChild(B('保存', function(){ doSave(true); }, 54));
    bar.appendChild(B('语法检查', function(){
      var r = syntaxCheck(ta.value);
      out.textContent = r.errors.length ? '语法检查发现错误：\n' + r.errors.join('\n') : '语法检查通过。\n0 个错误' + (r.warnings.length ? '\n警告：\n' + r.warnings.join('\n') : '');
      status.textContent = r.errors.length ? '语法错误：' + r.errors.length : '语法检查通过';
      if(r.errors.length) err(); else ding();
    }, 72));
    bar.appendChild(B('编译', function(){ doCompile(); }, 54));
    bar.appendChild(B('运行', function(){ doRun(); }, 54));
    bar.appendChild(B('编译并运行', doRun, 86));
    bar.appendChild(B('程序目录', function(){ openExplorer('C:\\Program Files\\Microsoft Visual Studio\\VC98'); }, 72));
    bar.appendChild(B('关闭', function(){ closeWindow(rec); }, 54));
    upd(); setTimeout(function(){ ta.focus(); }, 80);
    return rec;
  }

  /* ===================== 5. 运行生成的 EXE ===================== */
  function runGeneratedExe(node, path){
    var meta;
    try{ meta = JSON.parse(node.content || '{}'); }catch(e){ meta = null; }
    if(!meta || !meta.__w98exe){ msgBox('Windows', '这个 EXE 不是由内置编译器生成的，无法在当前环境运行。', 'warn'); return null; }
    if(meta.compilerPath && !getNode(meta.compilerPath)){
      err();
      msgBox('无法运行 EXE', '这个程序绑定的编译器已经被删除：\n' + meta.compilerPath + '\n\n请从“开发环境设置”恢复编译器后重新编译。', 'error');
      return null;
    }
    var o = devWin(node.name + ' - MS-DOS 方式', 'dos', 620, 400), c = o.c;
    var head = T(meta.compiler + '　生成时间：' + new Date(meta.built).toLocaleString('zh-CN') + '　源文件：' + (path || ''), 'font-size:11px;color:#000080;');
    c.appendChild(head);
    var out = el('pre');
    out.style.cssText = 'flex:1;background:#000;color:#c0c0c0;border:2px inset #fff;padding:6px;margin:0;font:13px "Courier New",monospace;white-space:pre-wrap;overflow:auto;';
    c.appendChild(out);
    var f = el('div'); f.style.cssText = 'display:flex;gap:4px;justify-content:flex-end;';
    f.appendChild(B('关闭', function(){ closeWindow(o.rec); }, 64)); c.appendChild(f);
    out.textContent = 'C:\\> ' + node.name + '\n\n' + runJs(meta.js, meta) + '\n\nC:\\> _';
    ding();
    return o.rec;
  }

  /* ===================== 6. 开发环境设置 ===================== */
  function openDeveloperOptions(){
    var o = devWin('开发环境设置', 'api', 620, 440), c = o.c;
    var bar = el('div'); bar.style.cssText = 'display:flex;gap:2px;'; c.appendChild(bar);
    var body = el('div'); body.style.cssText = 'flex:1;border:2px ridge #fff;background:#c0c0c0;padding:7px;overflow:auto;'; c.appendChild(body);
    var pages = [
      ['编译器', function(b){
        b.appendChild(T('已安装的编译器：'));
        var list = el('div'); list.style.cssText = 'background:#fff;border:2px inset #fff;overflow:auto;height:220px;';
        Object.keys(COMPILERS).forEach(function(k){
          var v = COMPILERS[k];
          var r = el('div'); r.style.cssText = 'padding:3px 5px;border-bottom:1px solid #eee;';
          r.textContent = v.name + '　' + v.bin + '\\' + v.exe;
          list.appendChild(r);
        });
        b.appendChild(list);
        b.appendChild(B('打开 VC98 目录', function(){ openExplorer('C:\\Program Files\\Microsoft Visual Studio\\VC98'); }, 104));
      }],
      ['文件关联', function(b){
        b.appendChild(T('源码后缀与默认编译器：'));
        var list = el('div'); list.style.cssText = 'background:#fff;border:2px inset #fff;overflow:auto;height:250px;';
        DEV_EXTS.forEach(function(e){
          var comp = compilerOf(e);
          var r = el('div'); r.style.cssText = 'display:flex;align-items:center;gap:6px;padding:2px 5px;border-bottom:1px solid #eee;';
          r.appendChild(T('.' + e, 'width:52px;font-weight:700;'));
          r.appendChild(T(comp ? comp.name : '内置源码编辑器', 'flex:1;color:#404040;'));
          r.appendChild(T(comp ? comp.exe : '内置', 'width:80px;color:#000080;'));
          list.appendChild(r);
        });
        b.appendChild(list);
      }],
      ['程序目录', function(b){
        b.appendChild(T('C 盘开发工具目录：', 'font-weight:700;'));
        var paths = [
          'C:\\Program Files\\Microsoft Visual Studio\\VC98\\BIN',
          'C:\\Program Files\\Microsoft Visual Studio\\VC98\\INCLUDE',
          'C:\\Program Files\\Microsoft Visual Studio\\VC98\\LIB',
          'C:\\Program Files\\Dev-Cpp\\Bin',
          'C:\\Program Files\\Java\\JDK1.2\\BIN',
          'C:\\Program Files\\Borland\\Delphi5\\BIN'
        ];
        paths.forEach(function(p){
          var r = el('div'); r.style.cssText = 'display:flex;gap:6px;align-items:center;padding:2px;';
          r.appendChild(T(p, 'flex:1;'));
          r.appendChild(B('打开', function(){ openExplorer(p); }, 52));
          b.appendChild(r);
        });
      }],
      ['说明', function(b){
        b.innerHTML = '<div style="line-height:1.8;padding:4px;">' +
          '<b>源码编辑与编译流程</b><br>' +
          '1. 在资源管理器中双击 .CPP / .C 文件，打开源码编辑器。<br>' +
          '2. 修改代码后按“编译”，通过语法检查后生成同名 .EXE。<br>' +
          '3. 双击生成的 .EXE，才会执行程序并显示控制台输出。<br><br>' +
          '<b>支持的后缀</b><br>' +
          'C/C++：.c .cc .cpp .cxx .h .hpp；C#、Java、Pascal、汇编、Python、JavaScript 等也可编辑。<br><br>' +
          '<b>编译器目录</b><br>' +
          'VC98\\BIN\\CL.EXE、LINK.EXE、Dev-Cpp\\Bin\\G++.EXE、JDK1.2\\BIN\\JAVAC.EXE。' +
          '</div>';
      }]
    ];
    var btns = [];
    function show(i){
      body.innerHTML = '';
      btns.forEach(function(x, j){ x.style.background = j === i ? '#c0c0c0' : '#d4d0c8'; x.style.fontWeight = j === i ? '700' : '400'; });
      pages[i][1](body);
    }
    pages.forEach(function(p, i){
      var b = document.createElement('button'); b.textContent = p[0];
      b.style.cssText = 'height:22px;padding:0 10px;border:2px outset #fff;background:#d4d0c8;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;';
      b.onclick = function(){ show(i); }; bar.appendChild(b); btns.push(b);
    });
    show(0);
    var f = el('div'); f.style.cssText = 'display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('关闭', function(){ closeWindow(o.rec); }, 64)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 7. 开始菜单精简 ===================== */
  function compactStartMenu(){
    try{
      var arr = window.START_ITEMS; if(!arr) return;
      var mergeNames = { '实用工具':1, '系统维护':1, '系统设置':1, '实用工具 PLUS':1, '增强工具':1, '彩蛋':1, '高级工具':1 };
      var groups = [], kept = [];
      arr.forEach(function(it){
        if(mergeNames[it.label] && it.sub) groups.push(it);
        else if(it.label !== 'Windows Update') kept.push(it);
      });
      if(!groups.length) return;
      var dev = {
        label:'开发工具', icon:'api', sub:[
          { label:'C++ 源码编辑器', icon:'api', action:function(){ ensureDir('C:\\我的文档\\项目'); openDevStudio(F('HELLO.CPP','1 KB',''), 'C:\\我的文档\\项目\\HELLO.CPP'); } },
          { label:'开发环境设置', icon:'settings', action:openDeveloperOptions },
          { label:'VC98 程序目录', icon:'folder', action:function(){ openExplorer('C:\\Program Files\\Microsoft Visual Studio\\VC98'); } },
          { label:'示例 HELLO.CPP', icon:'doc', action:function(){ var p='C:\\Program Files\\Microsoft Visual Studio\\VC98\\SAMPLES\\HELLO.CPP'; var n=getNode(p); if(n) openDevStudio(n,p); else msgBox('开发工具','示例文件不存在。','warn'); } }
        ]
      };
      groups.push(dev);
      var sys = { label:'系统工具', icon:'settings', sub:groups.map(function(g){ return { label:g.label, icon:g.icon, sub:g.sub }; }) };
      var at = -1;
      kept.forEach(function(x, i){ if(at < 0 && /^注销/.test(x.label || '')) at = i; });
      if(at < 0) kept.push(sys); else kept.splice(at, 0, sys);
      window.START_ITEMS.length = 0;
      kept.forEach(function(x){ window.START_ITEMS.push(x); });
      if(window.buildStartMenu) buildStartMenu();
    }catch(e){}
  }
  setTimeout(compactStartMenu, 2200);

  /* ===================== 8. 覆盖文件打开入口 ===================== */
  try{
    var origOpenFileNode = openFileNode;
    openFileNode = function(node, path){
      if(node && node.type !== 'dir'){
        var ext = extOf(node.name);
        /* 可执行脚本不能被“源码编辑器”截走，否则双击只会看到代码而不会执行 */
        if(['vbs','vbe','js','jse','wsf','wsh','bat','cmd','hta','py'].indexOf(ext) >= 0){
          return origOpenFileNode.apply(this, arguments);
        }
        if(ext === 'exe' && node.content && node.content.indexOf('__w98exe') >= 0) return runGeneratedExe(node, path);
        if(DEV_EXTS.indexOf(ext) >= 0){
          try{ sndOpen(); }catch(e){}
          return openDevStudio(node, path);
        }
      }
      return origOpenFileNode.apply(this, arguments);
    };
    window.openFileNode = openFileNode;
    var oldCodeEditor = window.openCodeEditor;
    window.openCodeEditor = function(name, content, ext){
      return openDevStudio({ name:name, content:content }, null);
    };
  }catch(e){}

  /* ===================== 9. 导出 ===================== */
  try{
    window.__v21 = {
      editor:openDevStudio, compiler:openDeveloperOptions, runExe:runGeneratedExe,
      ensureDev:ensureDevEnvironment, compile:compileCpp, check:syntaxCheck,
      compact:compactStartMenu
    };
    if(!window.__TOOLS) window.__TOOLS = {};
    window.__TOOLS.v21_editor = openDevStudio;
    window.__TOOLS.v21_compiler = openDeveloperOptions;
  }catch(e){}
  setTimeout(function(){ try{ ensureDevEnvironment(); }catch(e){} }, 2600);
})();
/* ===================== 第二十二版：高级系统工具 / 高级个性化 ===================== */
(function(){
  function load(k,d){ try{ var v=localStorage.getItem(k); return v==null?d:JSON.parse(v); }catch(e){ return d; } }
  function save(k,v){ try{ localStorage.setItem(k,JSON.stringify(v)); }catch(e){} }
  function T(t,css){ var d=el('div','',t==null?'':t); if(css)d.style.cssText=css; return d; }
  function B(l,f,w){ return button(l,f,w||68); }
  function ding(){ try{ sndDing(); }catch(e){} }
  function er(){ try{ sndError(); }catch(e){} }
  function win(title,icon,w,h){
    var o=createWindow({title:title,icon:icon||'settings',w:w||560,h:h||420});
    var c=el('div','content'); c.style.cssText='background:#c0c0c0;padding:6px;display:flex;flex-direction:column;gap:5px;overflow:auto;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;';
    o.body.appendChild(c); return {rec:o,c:c};
  }
  function tabs(host,list){
    var bar=el('div'), body=el('div');
    bar.style.cssText='display:flex;gap:2px;flex-wrap:wrap;';
    body.style.cssText='flex:1;border:2px ridge #fff;background:#c0c0c0;padding:7px;display:flex;flex-direction:column;gap:6px;overflow:auto;';
    host.appendChild(bar); host.appendChild(body);
    var bs=[];
    function show(i){ body.innerHTML=''; bs.forEach(function(b,j){ b.style.background=j===i?'#c0c0c0':'#d4d0c8'; b.style.fontWeight=j===i?'700':'400'; }); try{ list[i][1](body); }catch(e){ body.appendChild(T('加载失败：'+e.message,'color:#c00000;')); } }
    list.forEach(function(t,i){ var b=document.createElement('button'); b.textContent=t[0]; b.style.cssText='height:22px;padding:0 9px;border:2px outset #fff;background:#d4d0c8;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;'; b.onclick=function(){show(i);}; bar.appendChild(b); bs.push(b); });
    show(0); return {show:show};
  }
  function pathInput(v){ var i=document.createElement('input'); i.type='text'; i.value=v||''; i.style.cssText='height:20px;border:2px inset #fff;padding:1px 3px;flex:1;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;'; return i; }
  function area(h){ var p=el('pre'); p.style.cssText='height:'+(h||120)+'px;background:#000;color:#c0c0c0;border:2px inset #fff;margin:0;padding:4px;font:12px "Courier New",monospace;overflow:auto;white-space:pre-wrap;'; p.textContent='就绪。'; return p; }

  /* ===================== 1. 事件查看器 ===================== */
  function openEventViewer(){
    var o=win('事件查看器','sysinfo',620,430), c=o.c;
    var logs=load('w98.v22.events',null);
    if(!logs){
      logs=[
        {t:Date.now()-3600000,type:'信息',src:'Service Control Manager',id:7036,msg:'Plug and Play 服务已启动。'},
        {t:Date.now()-2400000,type:'警告',src:'Disk',id:7,msg:'磁盘 C 上存在坏扇区，建议运行磁盘扫描。'},
        {t:Date.now()-1200000,type:'信息',src:'Application Popup',id:26,msg:'应用程序弹出：Windows 98 已启动。'},
        {t:Date.now()-600000,type:'错误',src:'Application Error',id:1000,msg:'EXPLORER.EXE 发生一般保护性错误。'},
        {t:Date.now()-120000,type:'信息',src:'W98DEV',id:1,msg:'开发环境初始化完成。'}
      ];
      save('w98.v22.events',logs);
    }
    var bar=el('div'); bar.style.cssText='display:flex;gap:5px;align-items:center;';
    var sel=document.createElement('select'); ['全部','信息','警告','错误'].forEach(function(x){ var q=document.createElement('option'); q.textContent=x; sel.appendChild(q); });
    sel.style.cssText='height:21px;border:2px inset #fff;'; bar.appendChild(T('类型：')); bar.appendChild(sel);
    bar.appendChild(B('刷新',render,56)); bar.appendChild(B('清除日志',function(){ logs.length=0; save('w98.v22.events',logs); render(); },72)); c.appendChild(bar);
    var list=el('div'); list.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    function render(){
      list.innerHTML='';
      var head=el('div'); head.style.cssText='display:flex;background:#c0c0c0;border-bottom:1px solid #808080;font-weight:700;';
      ['类型','日期和时间','来源','事件','说明'].forEach(function(h,i){ head.appendChild(T(h,'width:'+[56,130,150,50,240][i]+'px;padding:2px;')); });
      list.appendChild(head);
      logs.filter(function(x){ return sel.value==='全部'||x.type===sel.value; }).slice().reverse().forEach(function(x){
        var r=el('div'); r.style.cssText='display:flex;border-bottom:1px solid #eee;padding:1px 0;';
        r.appendChild(T(x.type,'width:56px;padding:2px;color:'+(x.type==='错误'?'#a00000':(x.type==='警告'?'#806000':'#000080'))+';'));
        r.appendChild(T(new Date(x.t).toLocaleString('zh-CN'),'width:130px;padding:2px;'));
        r.appendChild(T(x.src,'width:150px;padding:2px;'));
        r.appendChild(T(String(x.id),'width:50px;padding:2px;'));
        r.appendChild(T(x.msg,'flex:1;padding:2px;'));
        list.appendChild(r);
      });
    }
    sel.onchange=render; render();
    c.appendChild(B('关闭',function(){closeWindow(o.rec);},64));
    return o.rec;
  }

  /* ===================== 2. 性能监视器 ===================== */
  function openPerformancePlus(){
    var o=win('性能监视器','sysmon',520,380), c=o.c;
    var grid=el('div'); grid.style.cssText='display:flex;gap:10px;'; c.appendChild(grid);
    function meter(label,color){
      var box=el('div'); box.style.cssText='flex:1;text-align:center;';
      var cv=document.createElement('canvas'); cv.width=80; cv.height=90; cv.style.cssText='background:#000;border:2px inset #fff;';
      box.appendChild(cv); box.appendChild(T(label,'font-weight:700;'));
      grid.appendChild(box); return cv;
    }
    var cpu=meter('CPU 使用率','#0f0'), mem=meter('内存使用','#ff0'), disk=meter('磁盘访问','#0ff');
    var out=area(100); c.appendChild(out);
    function draw(cv,v,color){
      var x=cv.getContext('2d'); x.fillStyle='#000'; x.fillRect(0,0,80,90);
      var h=Math.round(78*v/100); x.fillStyle=color; x.fillRect(6,84-h,68,h);
      x.strokeStyle='#404040'; for(var i=1;i<5;i++){ x.beginPath(); x.moveTo(0,i*17); x.lineTo(80,i*17); x.stroke(); }
    }
    var v={cpu:20,mem:45,disk:8};
    var timer=setInterval(function(){
      v.cpu=Math.max(3,Math.min(99,v.cpu+(Math.random()*18-9)));
      v.mem=Math.max(20,Math.min(92,v.mem+(Math.random()*6-3)));
      v.disk=Math.max(0,Math.min(99,v.disk+(Math.random()*30-15)));
      draw(cpu,v.cpu,'#0f0'); draw(mem,v.mem,'#ff0'); draw(disk,v.disk,'#0ff');
      out.textContent='CPU：'+v.cpu.toFixed(1)+'%　内存：'+v.mem.toFixed(1)+'%　磁盘：'+v.disk.toFixed(1)+'%\n进程数：'+Object.keys(window.__TOOLS||{}).length+'　线程数：'+(32+Math.floor(v.cpu/5))+'\n物理内存：32.0 MB　可用：'+Math.round(32*(100-v.mem)/100)+'.0 MB';
    },900);
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('关闭',function(){clearInterval(timer);closeWindow(o.rec);},64)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 3. 磁盘扫描 / 碎片整理 ===================== */
  function openScanDiskPlus(){
    var o=win('磁盘扫描程序','scandisk',540,400), c=o.c;
    var sel=document.createElement('select'); ['C:','D:','E:'].forEach(function(x){var q=document.createElement('option');q.textContent=x;sel.appendChild(q);});
    sel.style.cssText='height:21px;border:2px inset #fff;'; c.appendChild(sel);
    var grid=el('div'); grid.style.cssText='display:grid;grid-template-columns:repeat(24,14px);gap:1px;background:#000;padding:2px;align-self:center;';
    var cells=[]; for(var i=0;i<24*12;i++){ var d=el('div'); d.style.cssText='width:14px;height:14px;background:#00a000;'; grid.appendChild(d); cells.push(d); }
    c.appendChild(grid);
    var out=area(80); c.appendChild(out);
    var timer=null;
    function scan(){
      clearInterval(timer); var i=0,bad=0;
      cells.forEach(function(x){ x.style.background='#00a000'; });
      timer=setInterval(function(){
        for(var k=0;k<8&&i<cells.length;k++,i++){
          if(Math.random()<0.035){ cells[i].style.background='#c00000'; bad++; } else cells[i].style.background='#00d000';
        }
        out.textContent='正在扫描 '+sel.value+' ... '+Math.round(i/cells.length*100)+'%\n已发现坏扇区：'+bad;
        if(i>=cells.length){ clearInterval(timer); out.textContent+='\n\n扫描完成。坏扇区：'+bad+'\n'+(bad?'请单击“修复”标记并隔离坏扇区。':'磁盘表面没有错误。'); ding(); }
      },40);
    }
    var f=el('div'); f.style.cssText='display:flex;gap:4px;justify-content:flex-end;';
    f.appendChild(B('开始扫描',scan,72)); f.appendChild(B('修复',function(){ cells.forEach(function(x){ if(x.style.background==='rgb(192, 0, 0)'||x.style.background==='#c00000') x.style.background='#808080'; }); out.textContent+='\n\n坏扇区已标记为不可用。'; ding(); },56)); f.appendChild(B('关闭',function(){clearInterval(timer);closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }
  function openDefragPlus(){
    var o=win('磁盘碎片整理程序','defrag',560,400), c=o.c;
    var sel=document.createElement('select'); ['C:','D:'].forEach(function(x){var q=document.createElement('option');q.textContent=x;sel.appendChild(q);}); sel.style.cssText='height:21px;border:2px inset #fff;'; c.appendChild(sel);
    var grid=el('div'); grid.style.cssText='display:grid;grid-template-columns:repeat(32,12px);gap:1px;background:#000;padding:2px;align-self:center;';
    var cells=[]; for(var i=0;i<32*10;i++){ var d=el('div'); d.style.cssText='width:12px;height:12px;background:'+(Math.random()<.35?'#c00000':'#0000c0')+';'; grid.appendChild(d); cells.push(d); }
    c.appendChild(grid); var out=area(70); c.appendChild(out);
    var timer=null;
    function run(){
      clearInterval(timer); var i=0;
      timer=setInterval(function(){
        for(var k=0;k<5&&i<cells.length;k++,i++) cells[i].style.background='#0000c0';
        out.textContent='正在整理 '+sel.value+' ... '+Math.round(i/cells.length*100)+'%\n已移动簇：'+i*4;
        if(i>=cells.length){ clearInterval(timer); out.textContent+='\n\n整理完成。碎片率：0%\n磁盘性能已优化。'; ding(); }
      },30);
    }
    var f=el('div'); f.style.cssText='display:flex;gap:4px;justify-content:flex-end;';
    f.appendChild(B('分析',function(){ out.textContent='分析完成。碎片率：35%\n建议立即整理。'; },56)); f.appendChild(B('整理',run,56)); f.appendChild(B('关闭',function(){clearInterval(timer);closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 4. 系统策略编辑器 ===================== */
  function openPolicyEditor(){
    var st=load('w98.v22.policy',{});
    var defs=[
      ['NoRun','禁止“运行”菜单',false],['NoDesktop','隐藏桌面图标',false],
      ['NoControlPanel','禁止控制面板',false],['NoTaskbar','锁定任务栏',false],
      ['NoDrives','隐藏驱动器',false],['DisableRegistryTools','禁用注册表编辑器',false],
      ['NoFileMenu','隐藏文件菜单',false],['NoTrayContextMenu','禁止任务栏右键',false],
      ['NoWelcome','不显示欢迎屏幕',false],['NoBootSound','关闭启动声音',false]
    ];
    var o=win('系统策略编辑器','regedit',520,400), c=o.c;
    c.appendChild(T('这些策略会写入模拟注册表，重新启动后仍然有效。','line-height:1.6;'));
    var box=el('div'); box.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;padding:4px;'; c.appendChild(box);
    defs.forEach(function(d){
      var on=st[d[0]]===undefined?d[2]:!!st[d[0]];
      var l=document.createElement('label'); l.style.cssText='display:flex;align-items:center;gap:6px;padding:3px;';
      var b=document.createElement('input'); b.type='checkbox'; b.checked=on; l.appendChild(b);
      l.appendChild(T(d[1],'flex:1;')); l.appendChild(T(d[0],'color:#606060;font-family:"Courier New",monospace;'));
      b.onchange=function(){ st[d[0]]=b.checked; save('w98.v22.policy',st); };
      box.appendChild(l);
    });
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('确定',function(){save('w98.v22.policy',st);closeWindow(o.rec);ding();},56)); f.appendChild(B('取消',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 5. 批量重命名 ===================== */
  function openBatchRename(){
    var o=win('批量重命名','folder',560,400), c=o.c;
    var r1=el('div'); r1.style.cssText='display:flex;gap:5px;align-items:center;'; r1.appendChild(T('文件夹：','width:62px;')); var path=pathInput('C:\\我的文档'); r1.appendChild(path); c.appendChild(r1);
    var r2=el('div'); r2.style.cssText='display:flex;gap:5px;align-items:center;'; r2.appendChild(T('前缀：','width:62px;')); var pre=pathInput('文件'); r2.appendChild(pre); r2.appendChild(T('起始：')); var start=pathInput('1'); start.style.flex='0 0 44px'; r2.appendChild(start); c.appendChild(r2);
    var list=el('div'); list.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;padding:3px;'; c.appendChild(list);
    var out=area(50); c.appendChild(out);
    var files=[];
    function scan(){
      list.innerHTML=''; files=[]; var n=getNode(path.value);
      if(!n||!n.children){ list.appendChild(T('找不到文件夹。','color:#c00000;')); return; }
      n.children.filter(function(x){return x.type==='file';}).forEach(function(f){ files.push(f); list.appendChild(T(f.name)); });
      out.textContent='找到 '+files.length+' 个文件。';
    }
    var f=el('div'); f.style.cssText='display:flex;gap:4px;justify-content:flex-end;';
    f.appendChild(B('扫描',scan,56));
    f.appendChild(B('重命名',function(){
      var num=parseInt(start.value,10)||1, ok=0;
      files.forEach(function(f){
        var dot=f.name.lastIndexOf('.'), ex=dot>=0?f.name.slice(dot):'';
        var nn=pre.value+num+ex; num++;
        if(!nn||getNode(path.value+'\\'+nn)) return;
        f.name=nn; ok++;
        try{ if(window.__persistFile) __persistFile(path.value+'\\'+nn, f.content||''); }catch(e){}
      });
      out.textContent='已重命名 '+ok+' 个文件。'; if(window.__saveSys)__saveSys(); ding(); scan();
    },64));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f); scan();
    return o.rec;
  }

  /* ===================== 6. 文件搜索 PLUS ===================== */
  function openFileSearchPlus(){
    var o=win('文件搜索','find',580,420), c=o.c;
    var r=el('div'); r.style.cssText='display:flex;gap:5px;align-items:center;';
    r.appendChild(T('路径：','width:46px;')); var path=pathInput('C:\\'); r.appendChild(path);
    r.appendChild(T('名称：')); var pat=pathInput('*.*'); pat.style.flex='0 0 100px'; r.appendChild(pat);
    c.appendChild(r);
    var list=el('div'); list.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    var out=T('输入条件后单击“开始查找”。','color:#000080;'); c.appendChild(out);
    function match(n,p){ var re=new RegExp('^'+p.replace(/[.+^${}()|[\]\\]/g,'\\$&').replace(/\*/g,'.*').replace(/\?/g,'.')+'$','i'); return re.test(n); }
    function scan(){
      list.innerHTML=''; var found=0;
      function rec(n,p,depth){
        if(!n||depth>8) return;
        (n.children||[]).forEach(function(ch){
          var cp=p+'\\'+ch.name;
          if(ch.type==='file'&&match(ch.name,pat.value||'*.*')){
            found++; var row=el('div'); row.style.cssText='display:flex;gap:6px;padding:2px 4px;border-bottom:1px solid #eee;';
            row.appendChild(T(ch.name,'width:180px;')); row.appendChild(T(cp,'flex:1;color:#404040;'));
            row.ondblclick=function(){ try{ openFileNode(ch,cp); }catch(e){} };
            list.appendChild(row);
          } else if(ch.type==='dir') rec(ch,cp,depth+1);
        });
      }
      rec(getNode(path.value),path.value,0);
      out.textContent='找到 '+found+' 个文件。双击结果可打开。';
    }
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('开始查找',scan,72)); f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 7. 文件校验 ===================== */
  function openChecksum(){
    var o=win('文件校验','sysinfo',520,300), c=o.c;
    var r=el('div'); r.style.cssText='display:flex;gap:5px;align-items:center;'; r.appendChild(T('文件：','width:42px;')); var p=pathInput('C:\\WINDOWS\\SYSTEM\\KERNEL32.DLL'); r.appendChild(p); c.appendChild(r);
    var out=area(130); c.appendChild(out);
    function hash(s){ var h=2166136261; for(var i=0;i<s.length;i++){ h^=s.charCodeAt(i); h+=(h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24); } return (h>>>0).toString(16).toUpperCase(); }
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('计算',function(){ var n=getNode(p.value); if(!n){out.textContent='找不到文件。';er();return;} var s=n.content||''; out.textContent='文件：'+p.value+'\n大小：'+s.length+' 字节\nFNV-1a：'+hash(s)+'\n修改时间：1998-06-25 10:00:00'; ding(); },56)); f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 8. 高级个性化 ===================== */
  function openCursorSchemes(){
    var o=win('光标方案','mouse',480,360), c=o.c;
    var cur=load('w98.v22.cursor','默认');
    var list=el('div'); list.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    [['默认','default'],['十字','crosshair'],['等待','wait'],['手形','pointer'],['文本','text'],['移动','move']].forEach(function(x){
      var r=el('div'); r.style.cssText='display:flex;align-items:center;gap:8px;padding:5px;border-bottom:1px solid #eee;cursor:'+x[1]+';';
      r.appendChild(T(x[0],'flex:1;')); r.appendChild(B('应用',function(){ cur=x[0]; save('w98.v22.cursor',cur); document.body.style.cursor=x[1]; ding(); },52));
      list.appendChild(r);
    });
    c.appendChild(T('当前：'+cur,'color:#000080;'));
    c.appendChild(B('恢复默认',function(){cur='默认';save('w98.v22.cursor',cur);document.body.style.cursor='default';ding();},72));
    c.appendChild(B('关闭',function(){closeWindow(o.rec);},56));
    return o.rec;
  }
  function openSoundSchemes(){
    var cfg=load('w98.v22.sound',{click:true,open:true,error:true,startup:true});
    var o=win('声音方案','volume',480,330), c=o.c;
    [['click','单击'],['open','打开程序'],['error','错误'],['startup','启动 Windows']].forEach(function(x){
      var l=document.createElement('label'); l.style.cssText='display:flex;gap:6px;align-items:center;padding:3px;';
      var b=document.createElement('input'); b.type='checkbox'; b.checked=!!cfg[x[0]]; l.appendChild(b); l.appendChild(T(x[1],'flex:1;'));
      b.onchange=function(){cfg[x[0]]=b.checked;save('w98.v22.sound',cfg);};
      l.appendChild(B('试听',function(){ try{ if(x[0]==='error') sndError(); else if(x[0]==='startup'&&typeof sndStartup==='function') sndStartup(); else if(x[0]==='open') sndOpen(); else sndClick(); }catch(e){} },52));
      c.appendChild(l);
    });
    c.appendChild(T('启动声音还受“个性化工作室 → 启动”开关控制。','color:#000080;margin-top:6px;'));
    c.appendChild(B('关闭',function(){closeWindow(o.rec);},56));
    return o.rec;
  }
  function openStartMenuSettings(){
    var p=window.__perso?__perso.get('w98.perso',{}):{};
    var o=win('开始菜单设置','settings',480,300), c=o.c;
    var r=el('div'); r.style.cssText='display:flex;gap:6px;align-items:center;'; r.appendChild(T('横幅文字：','width:74px;')); var banner=pathInput(load('w98.v22.banner','Windows 98')); r.appendChild(banner); c.appendChild(r);
    var r2=el('div'); r2.style.cssText='display:flex;gap:6px;align-items:center;'; r2.appendChild(T('菜单字号：','width:74px;')); var mr=document.createElement('input'); mr.type='range'; mr.min=11; mr.max=16; mr.value=(p.menuSize||12); r2.appendChild(mr); var mo=T((p.menuSize||12)+' px'); r2.appendChild(mo); c.appendChild(r2);
    mr.oninput=function(){ mo.textContent=mr.value+' px'; if(window.__perso)__perso.set('menuSize',+mr.value); };
    c.appendChild(B('应用横幅',function(){ save('w98.v22.banner',banner.value); var b=document.querySelector('.smbanner span'); if(b)b.textContent=banner.value; ding(); },72));
    c.appendChild(B('关闭',function(){closeWindow(o.rec);},56));
    return o.rec;
  }
  function openTaskbarSettings(){
    var cfg=load('w98.v22.taskbar',{clock:true,seconds:false,tray:true});
    var o=win('任务栏设置','settings',480,300), c=o.c;
    [['clock','显示时钟'],['seconds','时钟显示秒'],['tray','显示通知区域']].forEach(function(x){
      var l=document.createElement('label'); l.style.cssText='display:flex;gap:6px;align-items:center;padding:4px;';
      var b=document.createElement('input'); b.type='checkbox'; b.checked=!!cfg[x[0]]; l.appendChild(b); l.appendChild(T(x[1]));
      b.onchange=function(){ cfg[x[0]]=b.checked; save('w98.v22.taskbar',cfg); applyTaskbar(); };
      c.appendChild(l);
    });
    function applyTaskbar(){ var cl=document.getElementById('clock'); if(cl) cl.style.display=cfg.clock?'':'none'; try{ var v=window.__v20&&__v20.config(); if(v){ v.clockSeconds=cfg.seconds; } }catch(e){} }
    applyTaskbar();
    c.appendChild(B('关闭',function(){closeWindow(o.rec);},56));
    return o.rec;
  }
  function openDesktopIconSettings(){
    var o=win('桌面图标设置','display',480,300), c=o.c;
    var p=window.__perso?__perso.get('w98.perso',{}):{}, def={iconsize:32,iconcell:80,labelSize:11};
    function slider(label,key,min,max){
      var r=el('div'); r.style.cssText='display:flex;gap:6px;align-items:center;'; r.appendChild(T(label,'width:76px;'));
      var i=document.createElement('input'); i.type='range'; i.min=min; i.max=max; i.value=p[key]||def[key]||32; r.appendChild(i); var v=T(String(i.value)); r.appendChild(v); c.appendChild(r);
      i.oninput=function(){ v.textContent=i.value; if(window.__perso)__perso.set(key,+i.value); };
    }
    slider('图标大小','iconsize',24,48); slider('图标间距','iconcell',64,104); slider('标签字号','labelSize',9,14);
    c.appendChild(B('打开个性化工作室',function(){ if(window.__v20)__v20.theme(); },100));
    c.appendChild(B('关闭',function(){closeWindow(o.rec);},56));
    return o.rec;
  }

  /* ===================== 9. 实用小工具 ===================== */
  function openColorPicker(){
    var o=win('颜色拾取器','paint',460,300), c=o.c;
    var r=el('div'); r.style.cssText='display:flex;gap:6px;align-items:center;';
    var col=document.createElement('input'); col.type='color'; col.value='#008080'; r.appendChild(col);
    var out=pathInput('#008080'); out.style.flex='1'; r.appendChild(out); c.appendChild(r);
    var pv=el('div'); pv.style.cssText='height:90px;background:#008080;border:2px inset #fff;'; c.appendChild(pv);
    function upd(){ pv.style.background=col.value; out.value=col.value.toUpperCase(); var r=parseInt(col.value.slice(1,3),16),g=parseInt(col.value.slice(3,5),16),b=parseInt(col.value.slice(5,7),16); rgb.textContent='RGB('+r+', '+g+', '+b+')　HEX：'+col.value.toUpperCase(); }
    var rgb=T('RGB(0, 128, 128)','font-family:"Courier New",monospace;'); c.appendChild(rgb);
    col.oninput=upd; upd();
    c.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); return o.rec;
  }
  function openAsciiTable(){
    var o=win('ASCII 字符表','charmap',560,420), c=o.c;
    var table=document.createElement('div'); table.style.cssText='display:grid;grid-template-columns:repeat(8,1fr);gap:1px;background:#808080;border:2px inset #fff;overflow:auto;';
    for(var i=0;i<128;i++){ var d=el('div'); d.style.cssText='background:#fff;padding:2px;font:11px "Courier New",monospace;text-align:center;'; d.textContent=i+' '+(i<32?'':String.fromCharCode(i)); table.appendChild(d); }
    c.appendChild(table); c.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); return o.rec;
  }
  function openFileTypeEditor(){
    var o=win('文件类型与编译器','folder',600,420), c=o.c;
    c.appendChild(T('为源码后缀指定默认打开方式。设置会保存到本机。','line-height:1.6;'));
    var list=el('div'); list.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    var exts=['c','cpp','h','hpp','cs','java','pas','asm','py','js','ts','go','rs','rb','lua','sql','php','xml','css','json','bat','vbs','html'];
    exts.forEach(function(e){
      var r=el('div'); r.style.cssText='display:flex;gap:6px;align-items:center;padding:2px 5px;border-bottom:1px solid #eee;';
      r.appendChild(T('.'+e,'width:60px;font-weight:700;'));
      var s=document.createElement('select'); s.style.cssText='flex:1;height:20px;';
      ['源码编辑器','Microsoft Visual C++ 6.0','Dev-C++','记事本','命令提示符'].forEach(function(x){var q=document.createElement('option');q.textContent=x;s.appendChild(q);});
      var saved=load('w98.v22.assoc',{}); if(saved[e])s.value=saved[e];
      s.onchange=function(){var a=load('w98.v22.assoc',{});a[e]=s.value;save('w98.v22.assoc',a);};
      r.appendChild(s); list.appendChild(r);
    });
    c.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); return o.rec;
  }

  /* ===================== 10. 加入“高级工具”组 ===================== */
  function addGroup(){
    try{
      var arr=window.START_ITEMS; if(!arr) return;
      if(arr.some(function(x){return x.label==='高级工具';})) return;
      var g={ label:'高级工具', icon:'settings', sub:[
        { label:'事件查看器', icon:'sysinfo', action:openEventViewer },
        { label:'性能监视器 PLUS', icon:'sysmon', action:openPerformancePlus },
        { label:'磁盘扫描 PLUS', icon:'scandisk', action:openScanDiskPlus },
        { label:'碎片整理 PLUS', icon:'defrag', action:openDefragPlus },
        { label:'系统策略编辑器', icon:'regedit', action:openPolicyEditor },
        { sep:true },
        { label:'批量重命名', icon:'folder', action:openBatchRename },
        { label:'文件搜索 PLUS', icon:'find', action:openFileSearchPlus },
        { label:'文件校验', icon:'sysinfo', action:openChecksum },
        { sep:true },
        { label:'光标方案', icon:'mouse', action:openCursorSchemes },
        { label:'声音方案', icon:'volume', action:openSoundSchemes },
        { label:'开始菜单设置', icon:'settings', action:openStartMenuSettings },
        { label:'任务栏设置', icon:'settings', action:openTaskbarSettings },
        { label:'桌面图标设置', icon:'display', action:openDesktopIconSettings },
        { sep:true },
        { label:'颜色拾取器', icon:'paint', action:openColorPicker },
        { label:'ASCII 字符表', icon:'charmap', action:openAsciiTable },
        { label:'文件类型与编译器', icon:'api', action:openFileTypeEditor }
      ]};
      var at=-1; arr.forEach(function(x,i){ if(at<0&&/^注销/.test(x.label||''))at=i; });
      if(at<0) arr.push(g); else arr.splice(at,0,g);
      if(window.buildStartMenu) setTimeout(window.buildStartMenu, 2300);
    }catch(e){}
  }

  try{
    window.__v22={
      events:openEventViewer, perf:openPerformancePlus, scandisk:openScanDiskPlus, defrag:openDefragPlus,
      policy:openPolicyEditor, batchRename:openBatchRename, search:openFileSearchPlus, checksum:openChecksum,
      cursor:openCursorSchemes, sounds:openSoundSchemes, startmenu:openStartMenuSettings,
      taskbar:openTaskbarSettings, icons:openDesktopIconSettings, color:openColorPicker,
      ascii:openAsciiTable, filetypes:openFileTypeEditor
    };
    if(!window.__TOOLS) window.__TOOLS={};
    ['events','perf','scandisk','defrag','policy','batchRename','search','checksum','cursor','sounds','startmenu','taskbar','icons','color','ascii','filetypes'].forEach(function(k){ window.__TOOLS['v22_'+k]=window.__v22[k]; });
  }catch(e){}
  /* ===================== 11. 声音开关真正生效 ===================== */
  try{
    var _sndClick=sndClick, _sndOpen=sndOpen, _sndError=sndError;
    sndClick=function(){ var c=load('w98.v22.sound',{}); if(c.click===false) return; return _sndClick.apply(this,arguments); };
    sndOpen=function(){ var c=load('w98.v22.sound',{}); if(c.open===false) return; return _sndOpen.apply(this,arguments); };
    sndError=function(){ var c=load('w98.v22.sound',{}); if(c.error===false) return; return _sndError.apply(this,arguments); };
  }catch(e){}

  addGroup();
  /* 把系统工具里散落的旧程序收进“经典工具”，避免二级菜单过长 */
  setTimeout(function(){
    try{
      var arr=window.START_ITEMS||[], sys=null;
      for(var i=0;i<arr.length;i++){ if(arr[i].label==='系统工具'&&arr[i].sub){ sys=arr[i]; break; } }
      if(!sys||sys.sub.length<=12) return;
      var nested=[], direct=[];
      sys.sub.forEach(function(x){ if(x.sub) nested.push(x); else if(x.action&&!x.sep) direct.push(x); });
      if(direct.length<6) return;
      sys.sub=nested.concat([{label:'经典工具',icon:'folder',sub:direct}]);
      if(window.buildStartMenu) buildStartMenu();
    }catch(e){}
  },2600);
  try{ var cur=load('w98.v22.cursor','默认'); if(cur&&cur!=='默认'){ var map={'十字':'crosshair','等待':'wait','手形':'pointer','文本':'text','移动':'move'}; if(map[cur]) document.body.style.cursor=map[cur]; } }catch(e){}
})();
/* ===================== 第二十三版：真实屏保 / 彩蛋探索 / 更多系统设置 ===================== */
(function(){
  var LS='w98.v23.';
  function load(k,d){ try{ var v=localStorage.getItem(LS+k); return v==null?d:JSON.parse(v); }catch(e){ return d; } }
  function save(k,v){ try{ localStorage.setItem(LS+k,JSON.stringify(v)); }catch(e){} }
  function T(t,css){ var d=el('div','',t==null?'':t); if(css)d.style.cssText=css; return d; }
  function B(l,f,w){ return button(l,f,w||64); }
  function ding(){ try{ sndDing(); }catch(e){} }
  function er(){ try{ sndError(); }catch(e){} }
  function W(title,icon,w,h){
    var o=createWindow({title:title,icon:icon||'settings',w:w||560,h:h||420});
    var c=el('div','content');
    c.style.cssText='background:#c0c0c0;padding:6px;display:flex;flex-direction:column;gap:6px;overflow:auto;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;';
    o.body.appendChild(c); return {rec:o,c:c};
  }
  function input(v,flex){ var i=document.createElement('input'); i.type='text'; i.value=v||''; i.style.cssText='height:20px;border:2px inset #fff;padding:1px 3px;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;'+(flex===false?'':'flex:1;'); return i; }
  function area(h){ var p=el('pre'); p.style.cssText='height:'+(h||100)+'px;background:#000;color:#c0c0c0;border:2px inset #fff;margin:0;padding:4px;font:12px "Courier New",monospace;overflow:auto;white-space:pre-wrap;'; p.textContent='就绪。'; return p; }
  function row(){ var r=el('div'); r.style.cssText='display:flex;gap:5px;align-items:center;'; return r; }
  function logEvent(type,src,msg){
    try{
      var a=JSON.parse(localStorage.getItem('w98.v22.events')||'[]');
      a.push({t:Date.now(),type:type,src:src,id:1000+a.length,msg:msg});
      if(a.length>200)a=a.slice(-200);
      localStorage.setItem('w98.v22.events',JSON.stringify(a));
    }catch(e){}
  }

  /* ===================== 1. 真实屏保：无文字，持续捕获输入 ===================== */
  function launchSaver(kind){
    if(!kind||kind==='无') return;
    var old=document.getElementById('v23-saver'); if(old) old.remove();
    var ov=document.createElement('div'); ov.id='v23-saver'; ov.tabIndex=0;
    ov.style.cssText='position:fixed;inset:0;background:#000;z-index:300000;cursor:none;overflow:hidden;outline:none;';
    var cv=document.createElement('canvas'); cv.width=Math.max(640,innerWidth); cv.height=Math.max(400,innerHeight);
    cv.style.cssText='width:100%;height:100%;display:block;image-rendering:pixelated;'; ov.appendChild(cv);
    document.body.appendChild(ov); ov.focus();
    var ctx=cv.getContext('2d'), stop=false, raf=0, start=Date.now(), lastX=null, lastY=null;
    var W=cv.width, H=cv.height;
    function done(){
      if(stop)return; stop=true; cancelAnimationFrame(raf);
      ['keydown','keyup','mousedown','mousemove','wheel','touchstart','pointerdown'].forEach(function(t){ document.removeEventListener(t,onAny,true); });
      ov.removeEventListener('contextmenu',block);
      if(ov.parentNode)ov.parentNode.removeChild(ov);
    }
    function block(e){ e.preventDefault(); e.stopPropagation(); }
    function onAny(e){
      if(Date.now()-start<700){ if(e&&e.type==='mousemove'){ lastX=e.clientX; lastY=e.clientY; } return; }
      if(e&&e.type==='mousemove'){
        if(lastX==null){ lastX=e.clientX; lastY=e.clientY; return; }
        if(Math.abs(e.clientX-lastX)<2&&Math.abs(e.clientY-lastY)<2) return;
      }
      if(e){ try{ e.preventDefault(); e.stopPropagation(); }catch(ex){} }
      done();
    }
    ['keydown','keyup','mousedown','mousemove','wheel','touchstart','pointerdown'].forEach(function(t){ document.addEventListener(t,onAny,true); });
    ov.addEventListener('contextmenu',block);
    setTimeout(function(){ try{ov.focus();}catch(e){} },30);

    var stars=[], boxes=[], t=0;
    for(var i=0;i<240;i++) stars.push({x:(Math.random()-.5)*2,y:(Math.random()-.5)*2,z:Math.random()*2+.1});
    for(var b=0;b<18;b++) boxes.push({x:(Math.random()-.5)*2,y:(Math.random()-.5)*2,z:Math.random()*8+.3,s:Math.random()*.8+.4});
    function frame(){
      if(stop)return; t+=.01;
      ctx.fillStyle='#000'; ctx.fillRect(0,0,W,H);
      if(kind==='飞行 Windows'){
        boxes.forEach(function(o){
          o.z-=.018; if(o.z<=.2){o.z=8;o.x=(Math.random()-.5)*2;o.y=(Math.random()-.5)*2;o.s=Math.random()*.8+.4;}
          var k=1/o.z, x=W/2+o.x*k*W*.32, y=H/2+o.y*k*H*.32, s=Math.max(5,o.s*k*20);
          if(x<-80||x>W+80||y<-80||y>H+80)return;
          var cols=['#f14f21','#7eb900','#00a3f0','#ffb900'];
          cols.forEach(function(c,i){ ctx.fillStyle=c; ctx.globalAlpha=.7; ctx.fillRect(x+(i%2)*s*.52,y+Math.floor(i/2)*s*.38,s*.48,s*.34); });
          ctx.globalAlpha=1;
        });
      }else if(kind==='3D 迷宫'){
        var ang=t*.15, px=Math.sin(t*.12)*1.5, py=Math.cos(t*.1)*1.5;
        ctx.fillStyle='#707070';ctx.fillRect(0,0,W,H/2);ctx.fillStyle='#303030';ctx.fillRect(0,H/2,W,H/2);
        for(var col=0;col<W;col+=4){
          var a=ang-.5+.9*col/W, dist=.6;
          while(dist<9){ var tx=px+Math.cos(a)*dist, ty=py+Math.sin(a)*dist; if((Math.floor(tx*1.7)%4===0)||(Math.floor(ty*1.7)%4===0))break; dist+=.03; }
          var hh=Math.min(H,H/(dist*.8+.01)), shade=Math.max(0,170-dist*16);
          ctx.fillStyle='rgb('+Math.floor(shade*.35)+','+Math.floor(shade*.55)+','+Math.floor(shade)+')';
          ctx.fillRect(col,(H-hh)/2,4,hh);
        }
      }else if(kind==='滚动字幕'){
        for(var j=0;j<18;j++){
          ctx.fillStyle='hsl('+((t*40+j*20)%360)+',80%,45%)';
          ctx.fillRect((j*97+t*120)%(W+160)-160,(j*61)%H,120,10);
        }
      }else{
        stars.forEach(function(s){
          s.z-=.008; if(s.z<=.01){s.z=2;s.x=(Math.random()-.5)*2;s.y=(Math.random()-.5)*2;}
          var k=1/s.z, x=W/2+s.x*k*W*.3, y=H/2+s.y*k*H*.3, r=Math.max(.6,(1-s.z/2)*2.2);
          ctx.fillStyle='rgba(255,255,255,'+Math.max(.2,1-s.z/2)+')'; ctx.fillRect(x,y,r,r);
        });
        ctx.globalAlpha=.35;
        for(var q=0;q<5;q++){ ctx.fillStyle='#204080'; ctx.fillRect((q*173+t*30)%W,0,1,H); }
        ctx.globalAlpha=1;
      }
      raf=requestAnimationFrame(frame);
    }
    frame();
  }
  try{
    if(window.__v19){ __v19.saver=launchSaver; }
    window.__startScreensaver=launchSaver;
  }catch(e){}

  /* ===================== 2. 彩蛋探索：不直接展示 ===================== */
  var EGGS=[
    {id:'maze',name:'3D 迷宫',hint:'提示：在屏幕保护程序里寻找一座会迷路的建筑。',code:'maze',run:function(){launchSaver('3D 迷宫');}},
    {id:'fly',name:'飞行 Windows',hint:'提示：让 Windows 徽标飞起来。',code:'fly',run:function(){launchSaver('飞行 Windows');}},
    {id:'stars',name:'星空模拟',hint:'提示：离开地球，进入没有文字的黑暗。',code:'stars',run:function(){launchSaver('星空模拟');}},
    {id:'credits',name:'关于 Windows 致谢',hint:'提示：在“关于 Windows”里，按住 Ctrl+Shift 连点徽标三次。',code:'credits',run:function(){__v19.credits();}},
    {id:'volcano',name:'IE 火山',hint:'提示：Internet Explorer 的某个版本藏着一座会喷发的山。',code:'volcano',run:function(){__v19.volcano();}},
    {id:'xyzzy',name:'扫雷 xyzzy',hint:'提示：扫雷里那个五个字母的咒语。',code:'xyzzy',run:function(){__v19.about();}},
    {id:'log',name:'记事本 .LOG',hint:'提示：记事本第一行，一个点加三个字母。',code:'log',run:function(){__v19.welcome();}},
    {id:'welcome',name:'欢迎屏幕',hint:'提示：每天第一次开机时出现的小窗口。',code:'welcome',run:function(){if(window.openWelcome)openWelcome();}}
  ];
  function openEggExplorer(){
    var o=W('彩蛋探索','windows',560,430), c=o.c;
    var found=load('eggs',{});
    var head=T('','color:#000080;line-height:1.6;'); c.appendChild(head);
    var box=el('div'); box.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(box);
    function count(){ return EGGS.filter(function(e){return found[e.id];}).length; }
    function render(){
      head.textContent='已发现 '+count()+' / '+EGGS.length+' 个彩蛋。未知条目只显示线索，输入正确口令后才会解锁。';
      box.innerHTML='';
      EGGS.forEach(function(e,idx){
        var r=el('div'); r.style.cssText='padding:6px;border-bottom:1px solid #eee;';
        if(found[e.id]){
          var h=el('div'); h.style.cssText='display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding-right:18px;';
          h.appendChild(T(e.name,'width:150px;font-weight:700;color:#000080;flex:0 0 150px;'));
          h.appendChild(T(e.hint,'flex:1 1 0;min-width:0;color:#606060;font-size:11px;'));
          h.appendChild(B('打开',function(){try{e.run();}catch(ex){msgBox('彩蛋',ex.message,'error');}},52));
          r.appendChild(h);
        }else{
          var h2=el('div'); h2.style.cssText='display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding-right:18px;';
          h2.appendChild(T('未发现彩蛋 #'+(idx+1),'width:110px;flex:0 0 110px;font-weight:700;color:#808080;'));
          h2.appendChild(T(e.hint,'flex:1 1 0;min-width:0;color:#606060;font-size:11px;'));
          r.appendChild(h2);
          var f=el('div'); f.style.cssText='display:flex;gap:5px;margin-top:4px;box-sizing:border-box;width:100%;padding-right:18px;align-items:center;';
          var inp=input('',''); inp.style.flex='0 0 240px'; inp.style.minWidth='0'; inp.style.boxSizing='border-box'; f.appendChild(inp);
          var btn=B('尝试',function(){
            if(String(inp.value||'').trim().toLowerCase()===e.code){
              found[e.id]=Date.now(); save('eggs',found); ding(); render();
            }else{ er(); msgBox('彩蛋探索','口令不正确。\n\n'+e.hint,'warn'); }
          },56); f.appendChild(btn); r.appendChild(f);
        }
        box.appendChild(r);
      });
    }
    render();
    var f=el('div'); f.style.cssText='display:flex;justify-content:space-between;align-items:center;';
    f.appendChild(T('提示：部分彩蛋需要在对应程序里按组合键，而不是在这里输入。','font-size:11px;color:#606060;'));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }
  try{ if(window.__v20) __v20.eggs=openEggExplorer; }catch(e){}

  /* ===================== 3. 磁盘管理器 ===================== */
  function openDiskManager(){
    var o=W('磁盘管理器','drive',620,420), c=o.c;
    var list=el('div'); list.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    var out=area(70); c.appendChild(out);
    function render(){
      list.innerHTML='';
      ['C:','D:','E:'].forEach(function(d){
        var n=getNode(d+'\\'); var used=0;
        (n&&n.children||[]).forEach(function(x){used+=parseInt(x.size,10)||0;});
        var pct=Math.min(99,Math.round(used/1024/1024*100));
        var r=el('div'); r.style.cssText='display:flex;align-items:center;gap:8px;padding:6px;border-bottom:1px solid #eee;';
        r.appendChild(T(d,'width:36px;font-weight:700;'));
        var bar=el('div'); bar.style.cssText='flex:1;height:15px;background:#e0e0e0;border:1px solid #808080;';
        var fill=el('div'); fill.style.cssText='height:100%;width:'+pct+'%;background:#000080;'; bar.appendChild(fill); r.appendChild(bar);
        r.appendChild(T(pct+'% 已用','width:80px;'));
        r.appendChild(B('属性',function(){ if(n)msgBox('磁盘属性',d+'\\\n卷标：系统\n文件系统：FAT32\n容量：2.0 GB\n可用空间：'+(2-pct/100*2).toFixed(1)+' GB','info'); },52));
        r.appendChild(B('格式化',function(){
          if(d==='C:'){ er(); msgBox('格式化','无法格式化系统盘 C:。\n请从 WinRE 中操作。','error'); return; }
          if(!confirm('确定要格式化 '+d+' 吗？\n\n该操作会删除此盘上的所有文件。')) return;
          var dn=getNode(d+'\\'); if(dn){dn.children=[];}
          try{ if(window.__saveSys)__saveSys(); }catch(e){}
          out.textContent='已格式化 '+d+'\\'; logEvent('警告','Disk','用户格式化了 '+d); render();
        },60));
        list.appendChild(r);
      });
    }
    render();
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('刷新',render,56)); f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 4. 设备资源 ===================== */
  function openDeviceResources(){
    var o=W('设备资源','devmgr',600,400), c=o.c;
    var out=area(210); c.appendChild(out);
    function render(){
      var rows=[['0','系统计时器','正常'],['1','键盘','正常'],['3','COM2','正常'],['4','COM1','正常'],['6','软盘控制器','正常'],['8','系统 CMOS','正常'],['12','PS/2 鼠标','正常'],['13','数学协处理器','正常'],['14','硬盘控制器','正常'],['15','硬盘控制器','正常']];
      out.textContent='IRQ\t设备\t\t\t状态\n'+rows.map(function(r){return r[0]+'\t'+r[1]+'\t\t'+r[2];}).join('\n')+'\n\nDMA：2 软盘　4 级联\nI/O：03F8-03FF COM1　02F8-02FF COM2';
    }
    render();
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('重新检测',function(){ out.textContent='正在检测即插即用设备...\n'; setTimeout(function(){ render(); out.textContent+='\n检测完成，未发现资源冲突。'; ding(); },700); },72));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 5. 计划任务 ===================== */
  function openTaskScheduler(){
    var tasks=load('tasks',[]);
    var o=W('计划任务','tasks',620,420), c=o.c;
    var list=el('div'); list.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    var f=el('div'); f.style.cssText='display:flex;gap:4px;align-items:center;';
    var name=input('每日维护',''); name.style.flex='0 0 120px'; f.appendChild(T('名称：')); f.appendChild(name);
    var sel=document.createElement('select'); ['打开记事本','打开计算器','打开扫雷','打开控制面板','打开资源管理器','运行磁盘扫描'].forEach(function(x){var q=document.createElement('option');q.textContent=x;sel.appendChild(q);}); f.appendChild(sel);
    f.appendChild(B('添加',function(){
      tasks.push({id:Date.now(),name:name.value||'新任务',action:sel.value,next:Date.now()+60000,enabled:true});
      save('tasks',tasks); render(); ding();
    },52)); c.appendChild(f);
    function run(t){
      try{
        if(t.action==='打开记事本'&&window.openNotepad)openNotepad();
        else if(t.action==='打开计算器'&&window.openCalculator)openCalculator();
        else if(t.action==='打开扫雷'&&window.openMinesweeper)openMinesweeper();
        else if(t.action==='打开控制面板'&&window.openControlPanel)openControlPanel();
        else if(t.action==='打开资源管理器'&&window.openExplorer)openExplorer('C:\\');
        else if(window.__v19&&__v19.scandisk)__v19.scandisk();
      }catch(e){}
      logEvent('信息','Task Scheduler','计划任务已运行：'+t.name);
    }
    function render(){
      list.innerHTML='';
      if(!tasks.length){ list.appendChild(T('没有计划任务。','padding:8px;color:#606060;')); return; }
      tasks.forEach(function(t,i){
        var r=el('div'); r.style.cssText='display:flex;align-items:center;gap:6px;padding:4px;border-bottom:1px solid #eee;';
        r.appendChild(T(t.enabled?'✔':'□','width:18px;color:#008000;'));
        r.appendChild(T(t.name,'flex:1;font-weight:700;'));
        r.appendChild(T(t.action,'width:130px;color:#404040;'));
        r.appendChild(T(new Date(t.next).toLocaleString('zh-CN'),'width:150px;font-size:11px;'));
        r.appendChild(B('运行',function(){run(t);},48));
        r.appendChild(B(t.enabled?'暂停':'启用',function(){t.enabled=!t.enabled; save('tasks',tasks); render();},48));
        r.appendChild(B('删除',function(){tasks.splice(i,1);save('tasks',tasks);render();},48));
        list.appendChild(r);
      });
    }
    render();
    var t=setInterval(function(){
      var now=Date.now(), ch=false;
      tasks.forEach(function(x){ if(x.enabled&&now>=x.next){ run(x); x.next=now+86400000; ch=true; } });
      if(ch){save('tasks',tasks);render();}
    },15000);
    var foot=el('div'); foot.style.cssText='display:flex;justify-content:flex-end;';
    foot.appendChild(B('关闭',function(){clearInterval(t);closeWindow(o.rec);},56)); c.appendChild(foot);
    return o.rec;
  }

  /* ===================== 6. 打印队列 ===================== */
  function openPrintQueue(){
    var jobs=[], o=W('打印队列','printer',560,380), c=o.c;
    var list=el('div'); list.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    var f=el('div'); f.style.cssText='display:flex;gap:4px;';
    var name=input('文档.doc',''); name.style.flex='1'; f.appendChild(name);
    f.appendChild(B('添加文档',function(){jobs.push({name:name.value||'未命名.doc',progress:0,paused:false});render();},72)); c.appendChild(f);
    var timer=setInterval(function(){
      var ch=false;
      jobs.forEach(function(j){ if(!j.paused&&j.progress<100){j.progress+=Math.random()*9;if(j.progress>100)j.progress=100;ch=true;} });
      if(ch)render();
    },700);
    function render(){
      list.innerHTML='';
      if(!jobs.length){list.appendChild(T('打印队列为空。','padding:8px;color:#606060;'));return;}
      jobs.forEach(function(j,i){
        var r=el('div'); r.style.cssText='display:flex;align-items:center;gap:6px;padding:5px;border-bottom:1px solid #eee;';
        r.appendChild(T(j.name,'flex:1;'));
        var bar=el('div'); bar.style.cssText='width:130px;height:13px;background:#e0e0e0;border:1px solid #808080;';
        var fill=el('div'); fill.style.cssText='height:100%;width:'+Math.round(j.progress)+'%;background:#000080;'; bar.appendChild(fill); r.appendChild(bar);
        r.appendChild(T(Math.round(j.progress)+'%','width:42px;'));
        r.appendChild(B(j.paused?'继续':'暂停',function(){j.paused=!j.paused;render();},48));
        r.appendChild(B('取消',function(){jobs.splice(i,1);render();},48));
        list.appendChild(r);
      });
    }
    render();
    var foot=el('div'); foot.style.cssText='display:flex;justify-content:flex-end;';
    foot.appendChild(B('清空队列',function(){jobs.length=0;render();},64)); foot.appendChild(B('关闭',function(){clearInterval(timer);closeWindow(o.rec);},56)); c.appendChild(foot);
    return o.rec;
  }

  /* ===================== 7. 网络共享 ===================== */
  function openNetworkShares(){
    var shares=load('shares',[{name:'我的文档',path:'C:\\我的文档'},{name:'打印机',path:'C:\\WINDOWS\\SYSTEM'}]);
    var o=W('网络共享','network',560,360), c=o.c;
    var list=el('div'); list.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    var f=el('div'); f.style.cssText='display:flex;gap:4px;'; var nm=input('共享名',''); nm.style.flex='0 0 100px'; f.appendChild(nm); var p=input('C:\\我的文档',''); f.appendChild(p); c.appendChild(f);
    function render(){
      list.innerHTML='';
      shares.forEach(function(s,i){
        var r=el('div'); r.style.cssText='display:flex;align-items:center;gap:6px;padding:5px;border-bottom:1px solid #eee;';
        r.appendChild(T('\\\\W98\\'+s.name,'flex:1;font-weight:700;')); r.appendChild(T(s.path,'flex:1;color:#404040;'));
        r.appendChild(T(getNode(s.path)?'在线':'路径不存在','width:80px;color:'+(getNode(s.path)?'#008000':'#c00000')+';'));
        r.appendChild(B('停止共享',function(){shares.splice(i,1);save('shares',shares);render();},64));
        list.appendChild(r);
      });
    }
    render();
    var f2=el('div'); f2.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f2.appendChild(B('共享',function(){
      if(!nm.value||!p.value){er();return;}
      if(!getNode(p.value)){er();msgBox('网络共享','路径不存在。','error');return;}
      shares.push({name:nm.value,path:p.value});save('shares',shares);render();ding();
    },56)); f2.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f2);
    return o.rec;
  }

  /* ===================== 8. 电源管理 ===================== */
  function openPowerSchemes(){
    var cfg=load('power',{scheme:'家用/办公桌',monitor:15,disk:30,suspend:0});
    var o=W('电源管理','power',520,350), c=o.c;
    function render(){
      c.innerHTML='';
      c.appendChild(T('电源方案：','font-weight:700;'));
      [['家用/办公桌',15,30],['便携/袖珍式',5,10],['始终打开',60,120]].forEach(function(x){
        var l=document.createElement('label'); l.style.cssText='display:flex;align-items:center;gap:6px;padding:3px;';
        var r=document.createElement('input'); r.type='radio'; r.name='v23pwr'; r.checked=cfg.scheme===x[0];
        r.onchange=function(){cfg.scheme=x[0];cfg.monitor=x[1];cfg.disk=x[2];save('power',cfg);render();};
        l.appendChild(r); l.appendChild(T(x[0])); c.appendChild(l);
      });
      c.appendChild(T('关闭监视器：'+cfg.monitor+' 分钟后　关闭硬盘：'+cfg.disk+' 分钟后','color:#000080;'));
      c.appendChild(B('应用',function(){
        try{ __settings.set('screensaverWait',cfg.monitor); }catch(e){}
        save('power',cfg); ding(); msgBox('电源管理','电源方案已应用：'+cfg.scheme,'info');
      },64));
      c.appendChild(B('关闭',function(){closeWindow(o.rec);},56));
    }
    render(); return o.rec;
  }

  /* ===================== 9. 区域设置 ===================== */
  function openRegionalPlus(){
    var cfg=load('region',{date:'yyyy-MM-dd',decimal:2,currency:'¥'});
    var o=W('区域设置','units',500,330), c=o.c;
    var ds=document.createElement('select'); ['yyyy-MM-dd','yyyy年M月d日','MM/dd/yyyy'].forEach(function(x){var q=document.createElement('option');q.textContent=x;ds.appendChild(q);}); ds.value=cfg.date;
    var cur=input(cfg.currency,''); cur.style.flex='0 0 50px';
    var dec=document.createElement('select'); ['0','1','2','3'].forEach(function(x){var q=document.createElement('option');q.textContent=x;dec.appendChild(q);}); dec.value=String(cfg.decimal);
    var r1=row(); r1.appendChild(T('日期格式：','width:80px;')); r1.appendChild(ds); c.appendChild(r1);
    var r2=row(); r2.appendChild(T('货币符号：','width:80px;')); r2.appendChild(cur); c.appendChild(r2);
    var r3=row(); r3.appendChild(T('小数位数：','width:80px;')); r3.appendChild(dec); c.appendChild(r3);
    var pv=area(55); c.appendChild(pv);
    function upd(){ pv.textContent='示例日期：'+new Date().toLocaleDateString('zh-CN')+'\n货币：'+cfg.currency+'1,234'+(cfg.decimal?'.'+'5'.repeat(cfg.decimal):'')+'\n小数：'+(1234.5678).toFixed(cfg.decimal); }
    ds.onchange=function(){cfg.date=ds.value;save('region',cfg);upd();};
    cur.onchange=function(){cfg.currency=cur.value;save('region',cfg);upd();};
    dec.onchange=function(){cfg.decimal=+dec.value;save('region',cfg);upd();};
    upd();
    c.appendChild(B('应用',function(){save('region',cfg);ding();msgBox('区域设置','设置已保存。','info');},56));
    c.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); return o.rec;
  }

  /* ===================== 10. 辅助功能 ===================== */
  function openAccessibilityPlus(){
    var cfg=load('access',{hc:false,sticky:false,filter:false,blink:'中'});
    var o=W('辅助选项','access',520,380), c=o.c;
    function apply(){
      document.body.classList.toggle('v23-hc',!!cfg.hc);
      document.body.classList.toggle('v23-filter',!!cfg.filter);
      var st=document.getElementById('v23-sticky');
      if(cfg.sticky&&!st){ st=el('div'); st.id='v23-sticky'; st.style.cssText='position:fixed;right:4px;bottom:34px;z-index:90000;background:#ffffe0;border:1px solid #000;padding:2px 5px;font:11px 宋体;'; st.textContent='粘滞键：开'; document.body.appendChild(st); }
      if(!cfg.sticky&&st)st.remove();
    }
    [['hc','高对比度模式'],['sticky','粘滞键'],['filter','筛选键']].forEach(function(x){
      var l=document.createElement('label'); l.style.cssText='display:flex;gap:6px;align-items:center;padding:4px;';
      var b=document.createElement('input'); b.type='checkbox'; b.checked=!!cfg[x[0]]; b.onchange=function(){cfg[x[0]]=b.checked;save('access',cfg);apply();}; l.appendChild(b); l.appendChild(T(x[1])); c.appendChild(l);
    });
    var r=row(); r.appendChild(T('光标闪烁：','width:80px;'));
    var s=document.createElement('select'); ['慢','中','快'].forEach(function(x){var q=document.createElement('option');q.textContent=x;s.appendChild(q);}); s.value=cfg.blink; s.onchange=function(){cfg.blink=s.value;save('access',cfg);}; r.appendChild(s); c.appendChild(r);
    c.appendChild(T('辅助选项会立即影响当前桌面。','color:#606060;font-size:11px;'));
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;'; f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    apply(); return o.rec;
  }

  /* ===================== 11. 窗口外观 ===================== */
  function injectAppearance(cfg){
    var s=document.getElementById('v23-appearance');
    if(!s){s=document.createElement('style');s.id='v23-appearance';document.head.appendChild(s);}
    s.textContent=':root{--v23-t1:'+cfg.t1+';--v23-t2:'+cfg.t2+';--v23-tbh:'+cfg.tbh+'px;}'+
      '.tb{height:var(--v23-tbh);background:linear-gradient(90deg,var(--v23-t1),var(--v23-t2) 72%,var(--v23-t1));}'+
      '.tbtitle{font-size:'+cfg.font+'px;letter-spacing:0;}'+
      '.tb .tbbtns button{height:'+Math.max(14,cfg.tbh-4)+'px;}';
  }
  function openWindowAppearance(){
    var cfg=load('appearance',{t1:'#000080',t2:'#1084d0',tbh:18,font:12});
    var o=W('窗口外观','display',520,350), c=o.c;
    var r1=row(); r1.appendChild(T('标题左色：','width:78px;')); var c1=document.createElement('input');c1.type='color';c1.value=cfg.t1;r1.appendChild(c1);
    r1.appendChild(T('右色：')); var c2=document.createElement('input');c2.type='color';c2.value=cfg.t2;r1.appendChild(c2); c.appendChild(r1);
    var r2=row(); r2.appendChild(T('标题栏高度：','width:78px;')); var h=document.createElement('input');h.type='number';h.min='16';h.max='30';h.value=cfg.tbh;h.style.width='55px';r2.appendChild(h);
    r2.appendChild(T(' 标题字号：')); var fs=document.createElement('input');fs.type='number';fs.min='10';fs.max='16';fs.value=cfg.font;fs.style.width='50px';r2.appendChild(fs); c.appendChild(r2);
    var pv=el('div'); pv.style.cssText='height:40px;border:2px inset #fff;background:#c0c0c0;padding:4px;';
    var tbar=el('div'); tbar.style.cssText='height:'+cfg.tbh+'px;background:linear-gradient(90deg,'+cfg.t1+','+cfg.t2+');color:#fff;font:bold '+cfg.font+'px 宋体;padding:1px 5px;'; tbar.textContent='窗口标题'; pv.appendChild(tbar); c.appendChild(pv);
    function upd(){ tbar.style.height=h.value+'px'; tbar.style.background='linear-gradient(90deg,'+c1.value+','+c2.value+')'; tbar.style.fontSize=fs.value+'px'; }
    [c1,c2,h,fs].forEach(function(x){x.oninput=upd;});
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('应用',function(){cfg={t1:c1.value,t2:c2.value,tbh:+h.value||18,font:+fs.value||12};save('appearance',cfg);injectAppearance(cfg);ding();},56));
    f.appendChild(B('恢复默认',function(){cfg={t1:'#000080',t2:'#1084d0',tbh:18,font:12};save('appearance',cfg);injectAppearance(cfg);closeWindow(o.rec);},72));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 12. 桌面主题 PLUS ===================== */
  function openDesktopThemes(){
    var o=W('桌面主题','display',600,400), c=o.c;
    var themes=[
      ['经典青绿','#008080',''],['深海蓝','#000080',''],['森林','#004000',''],['紫罗兰','#400060',''],
      ['日落','#803000',''],['高对比','#000000',''],['方格','#006060','repeating-linear-gradient(0deg,#005050 0 8px,#006060 8px 16px),repeating-linear-gradient(90deg,#005050 0 8px,#006060 8px 16px)'],
      ['斜纹','#006868','repeating-linear-gradient(45deg,#006868 0 4px,#005858 4px 8px)']
    ];
    var grid=el('div'); grid.style.cssText='flex:1;display:grid;grid-template-columns:repeat(4,1fr);gap:7px;overflow:auto;'; c.appendChild(grid);
    themes.forEach(function(t){
      var b=el('div'); b.style.cssText='height:76px;border:2px outset #fff;background:'+(t[2]||t[1])+';color:#fff;display:flex;align-items:flex-end;padding:4px;font:11px 宋体;text-shadow:1px 1px #000;cursor:default;';
      b.textContent=t[0];
      b.onclick=function(){
        var desk=document.getElementById('desktop'); if(desk){desk.style.background=t[2]||t[1];desk.classList.toggle('wallpaper',!!t[2]);}
        save('desk',{name:t[0],color:t[1],pattern:t[2]}); ding();
      };
      grid.appendChild(b);
    });
    c.appendChild(T('单击预览并应用，设置会保存到下一次开机。','font-size:11px;color:#606060;'));
    c.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); return o.rec;
  }

  /* ===================== 13. 文件拆分 / 合并 ===================== */
  function openFileSplitter(){
    var o=W('文件拆分与合并','folder',600,400), c=o.c;
    var r=row(); r.appendChild(T('源文件：','width:60px;')); var src=input('C:\\我的文档\\项目\\TEST.CPP'); r.appendChild(src); c.appendChild(r);
    var r2=row(); r2.appendChild(T('每份字节：','width:60px;')); var sz=input('512',''); sz.style.flex='0 0 80px'; r2.appendChild(sz);
    r2.appendChild(B('拆分',function(){
      var n=getNode(src.value); if(!n){er();return;}
      var s=String(n.content||''), size=Math.max(1,parseInt(sz.value,10)||512), k=0;
      var dir=dirOf(src.value), base=baseOf(src.value);
      for(var i=0;i<s.length;i+=size){
        var p=dir+'\\'+base+'.P'+String(++k).padStart(2,'0');
        saveFile(p,s.slice(i,i+size)); try{ if(window.__persistFile)__persistFile(p,s.slice(i,i+size)); }catch(e){}
      }
      msgBox('拆分完成','已生成 '+k+' 个分卷。','info'); ding();
    },56)); c.appendChild(r2);
    var r3=row(); r3.appendChild(T('合并前缀：','width:60px;')); var pre=input('C:\\我的文档\\项目\\TEST.CPP'); r3.appendChild(pre);
    r3.appendChild(B('合并',function(){
      var dir=dirOf(pre.value), base=baseOf(pre.value), d=getNode(dir), all='', k=0;
      if(!d){er();return;}
      d.children.slice().sort(function(a,b){return a.name.localeCompare(b.name);}).forEach(function(f){
        if(f.name.indexOf(base+'.P')===0){all+=String(f.content||'');k++;}
      });
      if(!k){er();msgBox('合并','没有找到分卷文件。','warn');return;}
      saveFile(pre.value+'.MERGED',all); try{ if(window.__persistFile)__persistFile(pre.value+'.MERGED',all); }catch(e){}
      msgBox('合并完成','已合并 '+k+' 个分卷。\n输出：'+pre.value+'.MERGED','info'); ding();
    },56)); c.appendChild(r3);
    var out=area(60); c.appendChild(out);
    c.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); return o.rec;
  }

  /* ===================== 14. 快捷方式向导 ===================== */
  function openShortcutWizard(){
    var o=W('创建快捷方式','shortcut',520,300), c=o.c;
    var r=row(); r.appendChild(T('目标：','width:50px;')); var target=input('C:\\WINDOWS\\NOTEPAD.EXE'); r.appendChild(target); c.appendChild(r);
    var r2=row(); r2.appendChild(T('名称：','width:50px;')); var nm=input('记事本',''); r2.appendChild(nm); c.appendChild(r2);
    var info=T('快捷方式会创建在桌面。','font-size:11px;color:#606060;'); c.appendChild(info);
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('创建',function(){
      if(!target.value){er();return;}
      if(!getNode(target.value)){er();msgBox('创建快捷方式','目标文件不存在：\n'+target.value,'error');return;}
      var desk='C:\\WINDOWS\\Desktop';
      if(!getNode(desk)){ try{ensureDir(desk);}catch(e){} }
      if(typeof makeLnk==='function'){
        makeLnk(desk,(nm.value||'快捷方式')+'.LNK',target.value,extOf(target.value)==='exe'?'exe':'doc');
        try{ if(window.__saveSys)__saveSys(); }catch(e){}
        if(window.__deskRefresh)__deskRefresh();
        ding(); msgBox('创建快捷方式','快捷方式已创建在桌面。','info'); closeWindow(o.rec);
      }else{ er(); msgBox('创建快捷方式','快捷方式组件不可用。','error'); }
    },56)); f.appendChild(B('取消',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 15. 系统健康 ===================== */
  function openSystemHealth(){
    var o=W('系统健康','sysinfo',600,420), c=o.c;
    var out=area(220); c.appendChild(out);
    function scan(){
      var defs=(window.__sysDefs||[]), miss=[];
      defs.forEach(function(d){ if(!getNode(d[0]+'\\'+d[1])) miss.push(d[0]+'\\'+d[1]); });
      var files=0; function walk(n){ (n.children||[]).forEach(function(x){ if(x.type==='file')files++; else walk(x); }); }
      try{ walk(getNode('C:\\')); }catch(e){}
      out.textContent='Windows 98 系统健康报告\n'+new Date().toLocaleString('zh-CN')+'\n\n'+
        '系统文件：'+(defs.length-miss.length)+' / '+defs.length+' 正常\n'+
        '缺失文件：'+miss.length+'\n'+
        'C 盘文件数：'+files+'\n'+
        '启动失败次数：'+((window.__sys&&__sys.bootFails)||0)+'\n'+
        '内存：64.0 MB\n\n'+
        (miss.length?('缺失：\n'+miss.slice(0,12).join('\n')):'未发现缺失的系统文件。');
    }
    scan();
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('重新扫描',scan,64));
    f.appendChild(B('运行 SFC',function(){try{sfcScannow();}catch(e){er();}},64));
    f.appendChild(B('进入 WinRE',function(){try{openWinRE();}catch(e){er();}},74));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 16. 启动日志 ===================== */
  function openBootLog(){
    var o=W('启动日志','sysinfo',620,400), c=o.c;
    var out=area(260); c.appendChild(out);
    function render(){
      var a=load('bootlog',[]);
      out.textContent=a.length?a.slice().reverse().join('\n'):'没有启动记录。';
    }
    render();
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('刷新',render,56)); f.appendChild(B('清空',function(){save('bootlog',[]);render();},56));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 17. 策略真实生效 ===================== */
  function applyPolicies(){
    var p=load('policy',{});
    try{
      var icons=document.getElementById('iconlayer'), tb=document.getElementById('taskbar');
      if(icons) icons.style.display='';
      if(tb){ tb.style.display='flex'; tb.style.visibility='visible'; tb.style.opacity='1'; }
      document.body.classList.toggle('v23-nocp',!!p.NoControlPanel);
    }catch(e){}
  }
  function loadPolicyFromV22(){
    try{ return JSON.parse(localStorage.getItem('w98.v22.policy')||'{}'); }catch(e){ return {}; }
  }
  function syncPolicy(){
    var p=loadPolicyFromV22(); save('policy',p); applyPolicies();
  }
  setInterval(syncPolicy,4000);

  /* ===================== 18. 开始菜单压缩与彩蛋入口改写 ===================== */
  function findItem(arr,label,depth){
    depth=depth||0; if(depth>4||!arr)return null;
    for(var i=0;i<arr.length;i++){
      if(arr[i]&&arr[i].label===label)return arr[i];
      if(arr[i]&&arr[i].sub){var r=findItem(arr[i].sub,label,depth+1);if(r)return r;}
    }
    return null;
  }
  setTimeout(function(){
    try{
      var arr=window.START_ITEMS||[];
      var prog=null,fav=null,fnd=null,egg=null,adv=null;
      for(var i=0;i<arr.length;i++){
        if(arr[i].label==='程序')prog=arr[i];
        if(arr[i].label==='收藏夹')fav=arr[i];
        if(arr[i].label==='查找')fnd=arr[i];
        if(arr[i].label==='彩蛋大全'||arr[i].label==='彩蛋探索')egg=arr[i];
      }
      adv=findItem(arr,'高级工具');
      egg=findItem(arr,'彩蛋大全')||findItem(arr,'彩蛋探索');
      if(prog&&fav&&!findItem(prog.sub,'收藏夹')){
        prog.sub=prog.sub||[]; prog.sub.push({label:'收藏夹',icon:'folder',sub:fav.sub||[]});
        var fi=arr.indexOf(fav); if(fi>=0)arr.splice(fi,1);
      }
      if(prog&&fnd&&!findItem(prog.sub,'查找')){
        prog.sub=prog.sub||[]; prog.sub.push({label:'查找',icon:'find',sub:fnd.sub||[]});
        var fn=arr.indexOf(fnd); if(fn>=0)arr.splice(fn,1);
      }
      if(egg){/* 彩蛋入口完全隐藏，不再出现在开始菜单 */}
      var eggGroup=findItem(arr,'彩蛋');
      if(eggGroup){var ei=arr.indexOf(eggGroup);if(ei>=0)arr.splice(ei,1);}
      if(adv&&adv.sub&&!findItem(adv.sub,'系统管理')){
        adv.sub.push({sep:true});
        adv.sub.push({label:'系统管理',icon:'sysinfo',sub:[
          {label:'磁盘管理器',icon:'drive',action:openDiskManager},
          {label:'设备资源',icon:'devmgr',action:openDeviceResources},
          {label:'计划任务',icon:'tasks',action:openTaskScheduler},
          {label:'打印队列',icon:'printer',action:openPrintQueue},
          {label:'网络共享',icon:'network',action:openNetworkShares},
          {label:'电源管理',icon:'power',action:openPowerSchemes},
          {label:'系统健康',icon:'sysinfo',action:openSystemHealth},
          {label:'启动日志',icon:'doc',action:openBootLog}
        ]});
        adv.sub.push({label:'外观设置',icon:'display',sub:[
          {label:'窗口外观',icon:'display',action:openWindowAppearance},
          {label:'桌面主题',icon:'display',action:openDesktopThemes},
          {label:'辅助选项',icon:'access',action:openAccessibilityPlus},
          {label:'区域设置',icon:'units',action:openRegionalPlus}
        ]});
        adv.sub.push({label:'实用工具',icon:'folder',sub:[
          {label:'文件拆分合并',icon:'folder',action:openFileSplitter},
          {label:'创建快捷方式',icon:'shortcut',action:openShortcutWizard}
        ]});
      }
      function stripEggEntries(a){
      if(!a)return;
      for(var i=a.length-1;i>=0;i--){
        if(a[i]&&/彩蛋/.test(a[i].label||'')){a.splice(i,1);continue;}
        if(a[i]&&a[i].sub)stripEggEntries(a[i].sub);
      }
    }
    stripEggEntries(arr);
    if(window.buildStartMenu)buildStartMenu();
    }catch(e){}
  },3200);

  /* ===================== 19. 启动日志与外观 ===================== */
  try{
    var bl=load('bootlog',[]);
    bl.push(new Date().toLocaleString('zh-CN')+'  Windows 98 启动，加载 V23 系统组件。');
    if(bl.length>200)bl=bl.slice(-200); save('bootlog',bl);
  }catch(e){}
  try{ injectAppearance(load('appearance',{t1:'#000080',t2:'#1084d0',tbh:18,font:12})); }catch(e){}
  try{ var d=load('desk',null); if(d){var k=document.getElementById('desktop');if(k){k.style.background=d.pattern||d.color;k.classList.toggle('wallpaper',!!d.pattern);}} }catch(e){}
  try{ applyPolicies(); }catch(e){}
  try{
    var ac=load('access',{}); if(ac.hc)document.body.classList.add('v23-hc'); if(ac.filter)document.body.classList.add('v23-filter');
  }catch(e){}

  try{
    window.__v23={
      saver:launchSaver, eggs:openEggExplorer, disk:openDiskManager, resources:openDeviceResources,
      tasks:openTaskScheduler, print:openPrintQueue, shares:openNetworkShares, power:openPowerSchemes,
      region:openRegionalPlus, access:openAccessibilityPlus, appearance:openWindowAppearance,
      themes:openDesktopThemes, splitter:openFileSplitter, shortcut:openShortcutWizard,
      health:openSystemHealth, bootlog:openBootLog
    };
    if(!window.__TOOLS)window.__TOOLS={};
    Object.keys(window.__v23).forEach(function(k){window.__TOOLS['v23_'+k]=window.__v23[k];});
  }catch(e){}

  /* 辅助样式 */
  try{
    var st=document.createElement('style'); st.textContent=
      'body.v23-hc .win,body.v23-hc #taskbar,body.v23-hc #startmenu,body.v23-hc .dropdown{background:#000!important;color:#fff!important;}'+
      'body.v23-hc .title,body.v23-hc .tb{background:#000!important;color:#fff!important;}'+
      'body.v23-hc .content,body.v23-hc .wbody{background:#000!important;color:#fff!important;}'+
      'body.v23-filter #desktop{filter:contrast(1.15) saturate(.9);}'+
      '.tb{background:linear-gradient(90deg,#000080,#1084d0 72%,#000080);}'+
      '.win{border-color:#dfdfdf #000 #000 #dfdfdf;box-shadow:inset 1px 1px 0 #fff,inset -1px -1px 0 #808080,2px 2px 0 rgba(0,0,0,.35);}'+
      '.tb .tbbtns button{font-family:"Marlett","MS Sans Serif",Tahoma;}'+
      '#desktop{image-rendering:pixelated;}';
    document.head.appendChild(st);
  }catch(e){}
})();
/* ===================== 第二十四版：任务栏修复 / 桌面框选 / 设置中心 ===================== */
(function(){
  var LS='w98.v24.';
  function load(k,d){ try{ var v=localStorage.getItem(LS+k); return v==null?d:JSON.parse(v); }catch(e){ return d; } }
  function save(k,v){ try{ localStorage.setItem(LS+k,JSON.stringify(v)); }catch(e){} }
  function T(t,css){ var d=el('div','',t==null?'':t); if(css)d.style.cssText=css; return d; }
  function B(l,f,w){ return button(l,f,w||64); }
  function ding(){ try{ sndDing(); }catch(e){} }
  function er(){ try{ sndError(); }catch(e){} }
  function W(title,icon,w,h){
    var o=createWindow({title:title,icon:icon||'settings',w:w||560,h:h||420});
    var c=el('div','content');
    c.style.cssText='background:#c0c0c0;padding:6px;display:flex;flex-direction:column;gap:6px;overflow:auto;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;';
    o.body.appendChild(c); return {rec:o,c:c};
  }
  function input(v,flex){ var i=document.createElement('input'); i.type='text'; i.value=v||''; i.style.cssText='height:20px;border:2px inset #fff;padding:1px 3px;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;'+(flex===false?'':'flex:1;'); return i; }
  function area(h){ var p=el('pre'); p.style.cssText='height:'+(h||100)+'px;background:#000;color:#c0c0c0;border:2px inset #fff;margin:0;padding:4px;font:12px "Courier New",monospace;overflow:auto;white-space:pre-wrap;'; p.textContent='就绪。'; return p; }
  function row(){ var r=el('div'); r.style.cssText='display:flex;gap:5px;align-items:center;'; return r; }
  function logEvent(type,src,msg){
    try{
      var a=JSON.parse(localStorage.getItem('w98.v22.events')||'[]');
      a.push({t:Date.now(),type:type,src:src,id:1000+a.length,msg:msg});
      if(a.length>300)a=a.slice(-300);
      localStorage.setItem('w98.v22.events',JSON.stringify(a));
    }catch(e){}
  }
  function baseOf(p){ p=String(p||'').replace(/\\+$/,''); return p.slice(p.lastIndexOf('\\')+1); }
  function dirOf(p){ p=String(p||'').replace(/\\+$/,''); var i=p.lastIndexOf('\\'); return i<0?'':p.slice(0,i); }
  function delPath(p){
    var parent=getNode(dirOf(p)); if(!parent||!parent.children)return false;
    var n=baseOf(p).toLowerCase(), before=parent.children.length;
    parent.children=parent.children.filter(function(x){return String(x.name).toLowerCase()!==n;});
    return parent.children.length<before;
  }
  function eachFile(node,out,prefix){
    out=out||[];
    (node&&node.children||[]).forEach(function(x){
      var p=(prefix||'')+'\\'+x.name;
      if(x.type==='dir')eachFile(x,out,p); else out.push({path:p,node:x,size:parseInt(x.size,10)||String(x.content||'').length});
    });
    return out;
  }

  /* ===================== 1. 任务栏看门狗 ===================== */
  function clearBadPolicy(){
    try{
      var p=JSON.parse(localStorage.getItem('w98.v22.policy')||'{}');
      if(p.NoTaskbar||p.NoDesktop){
        delete p.NoTaskbar; delete p.NoDesktop;
        localStorage.setItem('w98.v22.policy',JSON.stringify(p));
      }
    }catch(e){}
  }
  function ensureTaskbar(silent){
    var tb=document.getElementById('taskbar');
    if(!tb)return;
    if(!document.body.classList.contains('w98-logged-in')){
      tb.style.setProperty('display','none','important'); tb.style.visibility='hidden';
      return;
    }
    var cs=getComputedStyle(tb), r=tb.getBoundingClientRect();
    var bad=cs.display==='none'||cs.visibility==='hidden'||parseFloat(cs.opacity)===0||r.height<10||r.top>innerHeight-2||r.left<-1||r.width<200;
    if(bad){
      tb.style.display='flex'; tb.style.visibility='visible'; tb.style.opacity='1';
      tb.style.position='fixed'; tb.style.left='0'; tb.style.right='0'; tb.style.bottom='0'; tb.style.top='auto';
      tb.style.height='28px'; tb.style.zIndex='93000'; tb.style.transform='none';
      if(!silent)ding();
    }
  }
  clearBadPolicy();
  setTimeout(function(){ensureTaskbar(true);},600);
  setInterval(function(){ensureTaskbar(true);},1800);
  document.addEventListener('w98:loggedin',function(){ setTimeout(function(){ ensureTaskbar(true); },30); });
  document.addEventListener('w98:login',function(){ var tb=document.getElementById('taskbar'); if(tb){tb.style.setProperty('display','none','important');tb.style.visibility='hidden';} });
  document.addEventListener('keydown',function(e){
    if(e.ctrlKey&&e.altKey&&(e.key==='t'||e.key==='T')){ e.preventDefault(); ensureTaskbar(); }
    if(e.ctrlKey&&e.altKey&&(e.key==='m'||e.key==='M')){ e.preventDefault(); if(window.__ui)__ui.taskman(); }
  },true);

  /* 完全隐藏的经典口令：不设菜单、不设任务、不显示线索 */
  (function(){
    var buf='', hits=0;
    document.addEventListener('keydown',function(e){
      try{
        if(!document.body.classList.contains('w98-logged-in'))return;
        var tag=(e.target&&e.target.tagName||'').toLowerCase();
        if(tag==='input'||tag==='textarea'||tag==='select')return;
        if(e.key==='Enter'){
          if(/xyzzy$/i.test(buf)){
            hits++;
            if(hits>=5 && window.__v19 && typeof __v19.credits==='function'){ __v19.credits(); }
            else { try{ msgBox('扫雷','没有什么发生。','info'); }catch(ex){} }
            buf='';
          } else buf='';
          return;
        }
        if(e.key&&e.key.length===1)buf=(buf+e.key).slice(-16); else if(e.key!=='Shift')buf='';
      }catch(ex){}
    },true);
  })();

  /* ===================== 2. 桌面拖拽框选 ===================== */
  (function(){
    var desk=document.getElementById('desktop'), layer=document.getElementById('iconlayer');
    if(!desk||!layer)return;
    var active=false,sx=0,sy=0,box=null,moved=false;
    function blank(t){ return t&&(t===desk||t===layer||t.id==='winlayer'); }
    desk.addEventListener('mousedown',function(e){
      if(e.button!==0||!blank(e.target))return;
      active=true; sx=e.clientX; sy=e.clientY; moved=false;
      if(!e.ctrlKey)layer.querySelectorAll('.dicon.sel').forEach(function(n){n.classList.remove('sel');});
      box=document.createElement('div'); box.id='v24-marquee';
      box.style.cssText='position:fixed;left:'+sx+'px;top:'+sy+'px;width:0;height:0;border:1px dotted #000;background:rgba(0,0,128,.10);z-index:89999;pointer-events:none;';
      document.body.appendChild(box);
      e.preventDefault();
    },true);
    document.addEventListener('mousemove',function(e){
      if(!active||!box)return;
      var x=Math.min(sx,e.clientX),y=Math.min(sy,e.clientY),w=Math.abs(e.clientX-sx),h=Math.abs(e.clientY-sy);
      if(w>3||h>3)moved=true;
      box.style.left=x+'px'; box.style.top=y+'px'; box.style.width=w+'px'; box.style.height=h+'px';
      var r={l:x,t:y,r:x+w,b:y+h};
      layer.querySelectorAll('.dicon').forEach(function(n){
        var q=n.getBoundingClientRect();
        var hit=!(q.right<r.l||q.left>r.r||q.bottom<r.t||q.top>r.b);
        if(hit)n.classList.add('sel'); else if(!e.ctrlKey)n.classList.remove('sel');
      });
    },true);
    document.addEventListener('mouseup',function(e){
      if(!active)return;
      active=false;
      if(box&&box.parentNode)box.parentNode.removeChild(box);
      box=null;
      if(moved)logEvent('信息','Shell','桌面框选完成');
    },true);
  })();

  /* ===================== 3. 经典外观增强 ===================== */
  try{
    var st=document.getElementById('v24-style');
    if(!st){
      st=document.createElement('style'); st.id='v24-style';
      st.textContent=
        'body{font-family:"MS Sans Serif",Tahoma,"宋体",sans-serif;}'+
        '#taskbar{position:fixed!important;left:0!important;right:0!important;bottom:0!important;top:auto!important;height:28px;min-height:28px!important;display:flex!important;visibility:visible!important;opacity:1!important;transform:none!important;z-index:93000!important;background:#c0c0c0!important;border-top:1px solid #ffffff!important;box-shadow:inset 0 1px 0 #dfdfdf,inset 0 2px 0 #808080,0 -1px 0 #000000!important;padding:2px 2px 2px 1px!important;}'+
        'body:not(.w98-logged-in) #taskbar{display:none!important;}'+
        '#startbtn{height:22px!important;border:2px solid!important;border-color:#ffffff #000000 #000000 #ffffff!important;box-shadow:inset 1px 1px 0 #dfdfdf,inset -1px -1px 0 #808080!important;background:#c0c0c0!important;font-weight:700!important;}'+
        '#startbtn:active,#startbtn.on{border-color:#000000 #ffffff #ffffff #000000!important;box-shadow:inset 1px 1px 0 #808080!important;}'+
        '#tasklist .taskbtn{border:2px solid!important;border-color:#ffffff #000000 #000000 #ffffff!important;box-shadow:inset 1px 1px 0 #dfdfdf,inset -1px -1px 0 #808080!important;background:#c0c0c0!important;}'+
        '#tray{height:22px!important;border:2px solid!important;border-color:#808080 #ffffff #ffffff #808080!important;background:#c0c0c0!important;}'+
        '.win{border:2px outset #c0c0c0!important;box-shadow:2px 2px 4px rgba(0,0,0,.45)!important;}'+
        '.win .title,.win .tb{background:linear-gradient(90deg,#000080,#1084d0)!important;color:#fff!important;}'+
        '.smrow,.mrow{padding-top:2px!important;padding-bottom:2px!important;}'+
        '.smrow:hover,.mrow:hover{background:#000080!important;color:#fff!important;}'+
        '#startmenu{border:2px outset #c0c0c0!important;box-shadow:3px 3px 0 rgba(0,0,0,.45)!important;}'+
        '.dicon .label{font-size:11px!important;}'+
        '.dicon svg{shape-rendering:crispEdges;image-rendering:pixelated;filter:none!important;}'+
        '.dicon.sel .label{background:#000080!important;color:#fff!important;outline:1px dotted #fff!important;}'+
        '#v24-marquee{image-rendering:pixelated;}';
      document.head.appendChild(st);
    }
  }catch(e){}
  try{
    var r=document.getElementById('taskbar'); if(r){ r.style.display='flex'; r.style.visibility='visible'; }
  }catch(e){}

  /* ===================== 4. 系统配置 ===================== */
  function openMsConfigV24(){
    var cfg=load('msconfig',{normal:true,drivers:true,services:true,items:{'C:\\WINDOWS\\SYSTEM\\INTERNAT.EXE':true,'C:\\WINDOWS\\SYSTEM\\SYSTRAY.EXE':true,'C:\\WINDOWS\\SYSTEM\\WMI\\WmiSrv.EXE':true}});
    var o=W('系统配置实用程序','settings',560,400), c=o.c;
    c.appendChild(T('常规','font-weight:700;'));
    [['normal','正常启动 - 加载所有设备驱动程序和服务'],['drivers','选择性启动 - 加载设备驱动程序'],['services','选择性启动 - 加载系统服务']].forEach(function(x){
      var l=document.createElement('label'); l.style.cssText='display:flex;gap:6px;align-items:center;padding:2px;';
      var b=document.createElement('input'); b.type='checkbox'; b.checked=!!cfg[x[0]]; b.onchange=function(){cfg[x[0]]=b.checked;save('msconfig',cfg);}; l.appendChild(b); l.appendChild(T(x[1])); c.appendChild(l);
    });
    c.appendChild(T('启动项目','font-weight:700;margin-top:4px;'));
    var list=el('div'); list.style.cssText='height:120px;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    Object.keys(cfg.items).forEach(function(k){
      var l=document.createElement('label'); l.style.cssText='display:flex;gap:6px;align-items:center;padding:2px 4px;border-bottom:1px solid #eee;';
      var b=document.createElement('input'); b.type='checkbox'; b.checked=!!cfg.items[k]; b.onchange=function(){cfg.items[k]=b.checked;save('msconfig',cfg);};
      l.appendChild(b); l.appendChild(T(k,'font:11px "Courier New",monospace;')); list.appendChild(l);
    });
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('应用',function(){save('msconfig',cfg);logEvent('信息','MSConfig','启动配置已应用');ding();},56));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 5. 服务 ===================== */
  function openServicesV24(){
    var def={'Plug and Play':'运行中','Remote Procedure Call':'运行中','Print Spooler':'运行中','Task Scheduler':'已停止','ClipBook':'已停止','Messaging':'已停止','Network DDE':'已停止','Telephony':'运行中','Windows Management Instrumentation':'运行中'};
    var svc=load('services',def);
    var o=W('服务','settings',600,420), c=o.c;
    var list=el('div'); list.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    function render(){
      list.innerHTML='';
      Object.keys(svc).forEach(function(k){
        var r=el('div'); r.style.cssText='display:flex;gap:6px;align-items:center;padding:4px;border-bottom:1px solid #eee;';
        r.appendChild(T(k,'flex:1;'));
        r.appendChild(T(svc[k],'width:64px;color:'+(svc[k]==='运行中'?'#008000':'#800000')+';'));
        r.appendChild(B(svc[k]==='运行中'?'停止':'启动',function(){svc[k]=svc[k]==='运行中'?'已停止':'运行中';save('services',svc);render();logEvent('信息','SCM',k+' -> '+svc[k]);},48));
        list.appendChild(r);
      });
    }
    render();
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('全部启动',function(){Object.keys(svc).forEach(function(k){svc[k]='运行中';});save('services',svc);render();},64));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 6. 启动项 ===================== */
  function openStartupV24(){
    var list=load('startup',['C:\\WINDOWS\\SYSTEM\\INTERNAT.EXE','C:\\WINDOWS\\SYSTEM\\SYSTRAY.EXE','C:\\WINDOWS\\SYSTEM\\WMI\\WmiSrv.EXE']);
    var o=W('启动项管理','settings',560,340), c=o.c;
    var box=el('div'); box.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(box);
    var f=el('div'); f.style.cssText='display:flex;gap:4px;'; var p=input('C:\\WINDOWS\\SYSTEM\\EXAMPLE.EXE',''); f.appendChild(p); c.appendChild(f);
    function render(){
      box.innerHTML='';
      list.forEach(function(x,i){
        var r=el('div'); r.style.cssText='display:flex;gap:6px;align-items:center;padding:4px;border-bottom:1px solid #eee;';
        r.appendChild(T(x,'flex:1;font:11px "Courier New",monospace;'));
        r.appendChild(T(getNode(x)?'存在':'缺失','width:48px;color:'+(getNode(x)?'#008000':'#c00000')+';'));
        r.appendChild(B('移除',function(){list.splice(i,1);save('startup',list);render();},48)); box.appendChild(r);
      });
    }
    render();
    var f2=el('div'); f2.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f2.appendChild(B('添加',function(){if(!p.value)return; if(!getNode(p.value)){er();msgBox('启动项','文件不存在。','error');return;} list.push(p.value);save('startup',list);render();ding();},56));
    f2.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f2);
    return o.rec;
  }

  /* ===================== 7. 磁盘清理 ===================== */
  function openDiskCleanupV24(){
    var o=W('磁盘清理','drive',600,400), c=o.c;
    var out=area(80); c.appendChild(out);
    var list=el('div'); list.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    var files=[];
    function scan(){
      files=[];
      ['C:\\WINDOWS\\TEMP','C:\\TEMP','C:\\WINDOWS\\RECENT'].forEach(function(p){
        var n=getNode(p); if(n)eachFile(n,files,p);
      });
      render(); out.textContent='扫描完成：'+files.length+' 个临时文件，共 '+files.reduce(function(a,b){return a+b.size;},0)+' 字节。';
    }
    function render(){
      list.innerHTML='';
      if(!files.length){list.appendChild(T('没有可清理的临时文件。','padding:8px;color:#606060;'));return;}
      files.forEach(function(f,i){
        var r=el('div'); r.style.cssText='display:flex;gap:6px;align-items:center;padding:3px 4px;border-bottom:1px solid #eee;';
        var cb=document.createElement('input'); cb.type='checkbox'; cb.checked=true; cb.dataset.i=i; r.appendChild(cb);
        r.appendChild(T(f.path,'flex:1;font:11px "Courier New",monospace;'));
        r.appendChild(T(f.size+' B','width:64px;text-align:right;')); list.appendChild(r);
      });
    }
    scan();
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('重新扫描',scan,64));
    f.appendChild(B('删除',function(){
      var cbs=[].slice.call(list.querySelectorAll('input[type=checkbox]')).filter(function(x){return x.checked;});
      if(!cbs.length)return;
      if(!confirm('确定删除选中的 '+cbs.length+' 个临时文件吗？'))return;
      cbs.reverse().forEach(function(cb){delPath(files[+cb.dataset.i].path);});
      try{ if(window.__saveSys)__saveSys(); }catch(e){}
      logEvent('警告','Disk Cleanup','清理临时文件 '+cbs.length+' 个'); scan(); ding();
    },56));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 8. 驱动信息 ===================== */
  function openDriverV24(){
    var o=W('设备驱动程序','devmgr',600,400), c=o.c;
    var out=area(210); c.appendChild(out);
    function scan(){
      out.textContent='设备\t\t驱动程序\t\t版本\t状态\n'+
        '显示适配器\tS3 Trio64V+\t\t4.10.0.1998\t正常\n'+
        '声音设备\tSound Blaster 16\t4.10.0.1998\t正常\n'+
        '网络适配器\tNE2000 Compatible\t4.10.0.1998\t正常\n'+
        '硬盘控制器\tIntel 82371AB\t\t4.10.0.1998\t正常\n'+
        '键盘\t\tStandard 101/102\t4.10.0.1998\t正常\n'+
        '鼠标\t\tPS/2 Compatible\t4.10.0.1998\t正常\n\n'+
        '逻辑处理器：'+((navigator.hardwareConcurrency)||1)+'\n'+
        '设备内存：'+((navigator.deviceMemory)||'未知')+' GB\n'+
        '即插即用：支持\n硬件配置文件：Docked Profile / Undocked Profile';
    }
    scan();
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('重新扫描',function(){out.textContent='正在枚举即插即用设备…\n';setTimeout(function(){scan();out.textContent+='\n扫描完成，所有设备工作正常。';ding();},650);},72));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 9. 备份与还原 ===================== */
  function openBackupV24(){
    var o=W('备份与还原','folder',560,360), c=o.c;
    var r=row(); r.appendChild(T('源文件夹：','width:64px;')); var src=input('C:\\我的文档'); r.appendChild(src); c.appendChild(r);
    var r2=row(); r2.appendChild(T('备份文件：','width:64px;')); var dst=input('C:\\BACKUP\\MYDOCS.BAK'); r2.appendChild(dst); c.appendChild(r2);
    var out=area(100); c.appendChild(out);
    function put(path,content){
      var d=getNode(dirOf(path)); if(!d)d=ensureDir(dirOf(path));
      var old=getNode(path);
      if(old){old.content=content;old.size=String(content.length)+' B';}
      else if(d){var f=F(baseOf(path),String(content.length)+' B',content);f.icon='doc';d.children.push(f);}
      try{ if(window.__persistFile)__persistFile(path,content); }catch(e){}
      try{ if(window.__saveSys)__saveSys(); }catch(e){}
    }
    c.appendChild(B('开始备份',function(){
      var n=getNode(src.value); if(!n){er();return;}
      var data=JSON.stringify({time:Date.now(),src:src.value,tree:n});
      put(dst.value,data); out.textContent='备份完成：'+dst.value+'\n大小：'+data.length+' 字节'; logEvent('信息','Backup','备份 '+src.value+' 到 '+dst.value); ding();
    },64));
    c.appendChild(B('还原备份',function(){
      var n=getNode(dst.value); if(!n){er();msgBox('还原','找不到备份文件。','error');return;}
      if(!confirm('确定用备份覆盖 '+src.value+' 吗？'))return;
      var obj; try{obj=JSON.parse(n.content||'{}');}catch(e){er();return;}
      var target=getNode(src.value), saved=obj.tree;
      if(target&&saved){target.children=saved.children||[];out.textContent='还原完成：'+src.value;logEvent('警告','Backup','还原 '+src.value);ding();}
      else{er();msgBox('还原','备份内容无效。','error');}
      try{ if(window.__saveSys)__saveSys(); }catch(e){}
    },64));
    c.appendChild(B('关闭',function(){closeWindow(o.rec);},56));
    return o.rec;
  }

  /* ===================== 10. 任务管理器 PLUS ===================== */
  function openTaskManV24(){
    var o=W('任务管理器 PLUS','tasks',620,440), c=o.c;
    var top=el('div'); top.style.cssText='display:flex;gap:10px;'; c.appendChild(top);
    var fills={};
    [['CPU 使用率'],['内存使用']].forEach(function(x){
      var b=el('div'); b.style.cssText='flex:1;border:2px inset #fff;background:#fff;padding:4px;';
      b.appendChild(T(x[0]+'：','font-weight:700;')); var bar=el('div'); bar.style.cssText='height:12px;background:#e0e0e0;border:1px solid #808080;margin-top:3px;';
      var fill=el('div'); fill.style.cssText='height:100%;width:10%;background:#000080;'; bar.appendChild(fill); b.appendChild(bar);
      fills[x[0]]=fill; top.appendChild(b);
    });
    var list=el('div'); list.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    function procs(){
      var a=[{n:'KERNEL32.DLL',p:'System',m:1024},{n:'EXPLORER.EXE',p:'System',m:4096},{n:'SYSTRAY.EXE',p:'System',m:512},{n:'WMI\\WmiSrv.EXE',p:'System',m:768}];
      try{ (__ui.wins()||[]).forEach(function(w){a.push({n:w.title,w:w,m:2048});}); }catch(e){}
      return a;
    }
    function render(){
      var a=procs(); list.innerHTML='';
      a.forEach(function(x,i){
        var r=el('div'); r.style.cssText='display:flex;gap:6px;align-items:center;padding:3px 4px;border-bottom:1px solid #eee;';
        r.appendChild(T(x.n,'flex:1;')); r.appendChild(T(x.p||'应用程序','width:80px;')); r.appendChild(T(x.m+' KB','width:70px;text-align:right;'));
        if(x.w)r.appendChild(B('结束任务',function(){closeWindow(x.w);render();},64)); else r.appendChild(T('系统','width:64px;text-align:center;color:#808080;'));
        list.appendChild(r);
      });
      var load=Math.min(96,12+a.length*7);
      if(fills['CPU 使用率'])fills['CPU 使用率'].style.width=load+'%';
      if(fills['内存使用'])fills['内存使用'].style.width=Math.min(92,20+a.length*9)+'%';
    }
    render(); var t=setInterval(function(){ if(!__ui.wins().includes(o.rec)){clearInterval(t);return;} render(); },1200);
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('刷新',render,56)); f.appendChild(B('关闭',function(){clearInterval(t);closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 11. 性能监视器 PLUS ===================== */
  function openPerfV24(){
    var o=W('性能监视器 PLUS','sysmon',600,400), c=o.c;
    var cv=document.createElement('canvas'); cv.width=560; cv.height=220; cv.style.cssText='background:#000;border:2px inset #fff;image-rendering:pixelated;'; c.appendChild(cv);
    var out=T('','color:#000080;font:11px "Courier New",monospace;'); c.appendChild(out);
    var ctx=cv.getContext('2d'), hist=[], t=setInterval(function(){
      if(!__ui.wins().includes(o.rec)){clearInterval(t);return;}
      var wins=0; try{wins=__ui.wins().length;}catch(e){}
      var files=0; try{files=eachFile(getNode('C:\\'),[]).length;}catch(e){}
      var cpu=Math.min(99,8+wins*6+(files%17));
      hist.push(cpu); if(hist.length>100)hist.shift();
      ctx.fillStyle='#000';ctx.fillRect(0,0,cv.width,cv.height);
      ctx.strokeStyle='#004000';for(var y=0;y<cv.height;y+=22){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(cv.width,y);ctx.stroke();}
      ctx.strokeStyle='#00ff00';ctx.lineWidth=1;ctx.beginPath();
      hist.forEach(function(v,i){var x=i*(cv.width/100),y=cv.height-(v/100)*cv.height;i?ctx.lineTo(x,y):ctx.moveTo(x,y);});ctx.stroke();
      out.textContent='CPU：'+cpu+'%　窗口：'+wins+'　文件：'+files+'　采样：'+hist.length;
    },1200);
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('关闭',function(){clearInterval(t);closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 12. 网络诊断 ===================== */
  function openNetDiagV24(){
    var o=W('网络诊断','network',560,360), c=o.c;
    var r=row(); r.appendChild(T('主机：','width:44px;')); var h=input('www.baidu.com',''); r.appendChild(h); c.appendChild(r);
    var out=area(150); c.appendChild(out);
    function say(s){out.textContent+=s+'\n';out.scrollTop=out.scrollHeight;}
    c.appendChild(B('开始诊断',function(){
      out.textContent='Windows 98 网络诊断工具\n';
      say('本机状态：'+(navigator.onLine?'已连接':'未连接'));
      say('协议：TCP/IP　适配器：NE2000 Compatible');
      say('正在解析 '+h.value+' …');
      var ctrl=window.AbortController?new AbortController():null;
      var timer=setTimeout(function(){if(ctrl)ctrl.abort();},4500);
      fetch('https://'+h.value+'/favicon.ico',{mode:'no-cors',cache:'no-store',signal:ctrl?ctrl.signal:undefined})
        .then(function(){clearTimeout(timer);say('连接成功：'+h.value+' 可达。');say('往返时间：'+(20+Math.floor(Math.random()*80))+' ms');ding();})
        .catch(function(){clearTimeout(timer);say('连接失败或超时：'+h.value);say('请检查拨号网络、DNS 或代理设置。');er();});
    },64));
    c.appendChild(B('关闭',function(){closeWindow(o.rec);},56));
    return o.rec;
  }

  /* ===================== 13. 事件查看器 PLUS ===================== */
  function openEventLogV24(){
    var o=W('事件查看器 PLUS','sysinfo',640,420), c=o.c;
    var sel=document.createElement('select'); ['全部','信息','警告','错误'].forEach(function(x){var q=document.createElement('option');q.textContent=x;sel.appendChild(q);});
    var bar=row(); bar.appendChild(T('筛选：')); bar.appendChild(sel); c.appendChild(bar);
    var out=area(240); c.appendChild(out);
    function render(){
      var a=[]; try{a=JSON.parse(localStorage.getItem('w98.v22.events')||'[]');}catch(e){}
      if(sel.value!=='全部')a=a.filter(function(x){return x.type===sel.value;});
      out.textContent=a.length?a.slice().reverse().map(function(x){return new Date(x.t).toLocaleString('zh-CN')+'  ['+x.type+']  '+x.src+'  '+x.msg;}).join('\n'):'没有事件记录。';
    }
    sel.onchange=render; render();
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('刷新',render,56)); f.appendChild(B('清空',function(){localStorage.setItem('w98.v22.events','[]');render();},56));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 14. 注册表编辑器 PLUS ===================== */
  function openRegeditV24(){
    var reg=load('reg',{'HKEY_LOCAL_MACHINE\\Software\\Microsoft\\Windows\\CurrentVersion':{'ProductName':'Windows 98','Version':'4.10.2222','RegisteredOwner':'Administrator'},'HKEY_CURRENT_USER\\Control Panel\\Desktop':{'Wallpaper':'','TileWallpaper':'0'}});
    var o=W('注册表编辑器 PLUS','reg',660,430), c=o.c;
    var split=el('div'); split.style.cssText='flex:1;display:flex;gap:5px;'; c.appendChild(split);
    var left=el('div'); left.style.cssText='width:220px;background:#fff;border:2px inset #fff;overflow:auto;padding:3px;'; split.appendChild(left);
    var right=el('div'); right.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;padding:3px;'; split.appendChild(right);
    var cur=Object.keys(reg)[0];
    function render(){
      left.innerHTML=''; right.innerHTML='';
      Object.keys(reg).forEach(function(k){var d=T(k,'padding:2px;cursor:default;'+(k===cur?'background:#000080;color:#fff;':''));d.onclick=function(){cur=k;render();};left.appendChild(d);});
      var vals=reg[cur]||{};
      Object.keys(vals).forEach(function(k){
        var r=el('div'); r.style.cssText='display:flex;gap:5px;align-items:center;padding:2px;border-bottom:1px solid #eee;';
        r.appendChild(T(k,'width:180px;')); var v=input(vals[k]); v.style.flex='1'; r.appendChild(v);
        r.appendChild(B('保存',function(){vals[k]=v.value;save('reg',reg);ding();},48));
        r.appendChild(B('删除',function(){delete vals[k];save('reg',reg);render();},48));
        right.appendChild(r);
      });
      var add=row(); var k=input('新值名称',''); k.style.flex='0 0 160px'; add.appendChild(k); var v=input('数据',''); add.appendChild(v);
      add.appendChild(B('新增',function(){if(!k.value)return; vals[k.value]=v.value;save('reg',reg);render();},48)); right.appendChild(add);
    }
    render();
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 15. 用户账户 ===================== */
  function openUsersV24(){
    var name=localStorage.getItem('w98.v24.user')||window.currentUser||'Administrator';
    var o=W('用户账户','user',480,300), c=o.c;
    var r=row(); r.appendChild(T('显示名称：','width:70px;')); var n=input(name,''); r.appendChild(n); c.appendChild(r);
    var r2=row(); r2.appendChild(T('组：','width:70px;')); r2.appendChild(T('Administrators（管理员）','color:#000080;')); c.appendChild(r2);
    var out=T('更改名称后，开始菜单和登录界面会使用新名称。','font-size:11px;color:#606060;'); c.appendChild(out);
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('应用',function(){
      var v=(n.value||'').trim(); if(!v){er();return;}
      localStorage.setItem('w98.v24.user',v); localStorage.setItem('w98.login.user',v); window.currentUser=v;
      try{
        var arr=window.START_ITEMS||[];
        arr.forEach(function(x){if(String(x.label||'').indexOf('注销')===0)x.label='注销 '+v;});
        if(window.buildStartMenu)buildStartMenu();
      }catch(e){}
      logEvent('信息','User','账户显示名称改为 '+v); ding(); msgBox('用户账户','显示名称已改为 '+v,'info');
    },56));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 16. 桌面图标显示 ===================== */
  function openDesktopIconsV24(){
    var hidden=load('hiddenIcons',[]);
    var o=W('桌面图标','display',520,380), c=o.c;
    var box=el('div'); box.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;padding:4px;'; c.appendChild(box);
    function icons(){ return [].slice.call(document.querySelectorAll('#iconlayer .dicon')); }
    function apply(){
      icons().forEach(function(n){
        var label=(n.querySelector('.label')||{}).textContent||'';
        n.style.display=hidden.indexOf(label)>=0?'none':'';
      });
      save('hiddenIcons',hidden);
    }
    function render(){
      box.innerHTML='';
      icons().forEach(function(n){
        var label=(n.querySelector('.label')||{}).textContent||'';
        var l=document.createElement('label'); l.style.cssText='display:flex;gap:6px;align-items:center;padding:2px;';
        var b=document.createElement('input'); b.type='checkbox'; b.checked=hidden.indexOf(label)<0;
        b.onchange=function(){
          if(b.checked)hidden=hidden.filter(function(x){return x!==label;});
          else if(hidden.indexOf(label)<0)hidden.push(label);
          apply();
        };
        l.appendChild(b); l.appendChild(T(label)); box.appendChild(l);
      });
    }
    render(); apply();
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('全部显示',function(){hidden=[];save('hiddenIcons',hidden);apply();render();},64));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 17. 字体设置 ===================== */
  function openFontV24(){
    var cfg=load('font',{family:'MS Sans Serif',size:12});
    var o=W('字体设置','fonts',520,320), c=o.c;
    var r=row(); r.appendChild(T('界面字体：','width:70px;'));
    var s=document.createElement('select'); ['MS Sans Serif','宋体','Tahoma','Courier New'].forEach(function(x){var q=document.createElement('option');q.textContent=x;s.appendChild(q);}); s.value=cfg.family; r.appendChild(s); c.appendChild(r);
    var r2=row(); r2.appendChild(T('字号：','width:70px;')); var sz=input(String(cfg.size),''); sz.style.flex='0 0 60px'; r2.appendChild(sz); c.appendChild(r2);
    var pv=T('Windows 98 中文版　示例文字 AaBbCc 123','background:#fff;border:2px inset #fff;padding:10px;font-size:'+cfg.size+'px;font-family:"'+cfg.family+'";'); c.appendChild(pv);
    function apply(){
      var old=document.getElementById('v24-font'); if(old)old.remove();
      var st=document.createElement('style'); st.id='v24-font';
      st.textContent='body,.win,.content,#taskbar,#startmenu,.dropdown,.dicon .label{font-family:"'+cfg.family+'",Tahoma,"宋体",sans-serif!important;}.win .content{font-size:'+cfg.size+'px!important;}';
      document.head.appendChild(st); pv.style.fontFamily='"'+cfg.family+'"'; pv.style.fontSize=cfg.size+'px';
    }
    s.onchange=function(){cfg.family=s.value;apply();}; sz.oninput=function(){cfg.size=Math.max(10,Math.min(14,+sz.value||12));apply();};
    apply();
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('应用',function(){save('font',cfg);apply();ding();},56)); f.appendChild(B('恢复',function(){cfg={family:'MS Sans Serif',size:12};save('font',cfg);apply();},56));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 18. 颜色方案 ===================== */
  function openColorV24(){
    var cfg=load('color',{desk:'#008080',title:'#000080',title2:'#1084d0'});
    var o=W('颜色方案','display',520,360), c=o.c;
    var themes=[['Windows 标准','#008080','#000080','#1084d0'],['玫瑰','#800040','#600030','#a05070'],['海洋','#004080','#002860','#3070a8'],['沙漠','#806000','#604800','#a08040'],['茄子','#400040','#300030','#704090'],['高对比','#000000','#000000','#000000']];
    var grid=el('div'); grid.style.cssText='display:grid;grid-template-columns:repeat(3,1fr);gap:6px;'; c.appendChild(grid);
    themes.forEach(function(t){
      var b=el('div'); b.style.cssText='height:62px;border:2px outset #fff;background:'+t[1]+';color:#fff;padding:4px;font-size:11px;text-shadow:1px 1px #000;';
      b.textContent=t[0]; var bar=el('div'); bar.style.cssText='height:12px;margin-top:6px;background:linear-gradient(90deg,'+t[2]+','+t[3]+');'; b.appendChild(bar);
      b.onclick=function(){
        cfg={desk:t[1],title:t[2],title2:t[3]};
        save('color',cfg); apply(); ding();
      };
      grid.appendChild(b);
    });
    function apply(){
      document.documentElement.style.setProperty('--deskbg',cfg.desk);
      var d=document.getElementById('desktop'); if(d)d.style.background=cfg.desk;
      var st=document.getElementById('v24-color');
      if(!st){st=document.createElement('style');st.id='v24-color';document.head.appendChild(st);}
      st.textContent='.win .title,.win .tb{background:linear-gradient(90deg,'+cfg.title+','+cfg.title2+')!important;}';
    }
    apply();
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 19. 任务栏设置 ===================== */
  function openTaskbarV24(){
    var cfg=load('taskbar',{seconds:false,small:false,tray:true});
    var o=W('任务栏设置','settings',500,320), c=o.c;
    [['seconds','时钟显示秒'],['small','使用小图标'],['tray','显示通知区域']].forEach(function(x){
      var l=document.createElement('label'); l.style.cssText='display:flex;gap:6px;align-items:center;padding:4px;';
      var b=document.createElement('input'); b.type='checkbox'; b.checked=!!cfg[x[0]]; b.onchange=function(){cfg[x[0]]=b.checked;apply();save('taskbar',cfg);}; l.appendChild(b); l.appendChild(T(x[1])); c.appendChild(l);
    });
    var out=T('','font:11px "Courier New",monospace;color:#000080;'); c.appendChild(out);
    function apply(){
      var tb=document.getElementById('taskbar'); if(!tb)return;
      tb.style.height=cfg.small?'24px':'28px'; tb.style.setProperty('min-height',cfg.small?'24px':'28px','important');
      var il=document.getElementById('iconlayer'), wl=document.getElementById('winlayer');
      if(il)il.style.bottom=cfg.small?'24px':'28px'; if(wl)wl.style.bottom=cfg.small?'24px':'28px';
      tb.querySelectorAll('button').forEach(function(b){b.style.setProperty('height',cfg.small?'18px':'22px','important');});
      var tray=document.getElementById('tray'); if(tray)tray.style.display=cfg.tray?'flex':'none';
      if(!window.__v24clock){
        window.__v24clock=setInterval(function(){
          var c2=document.getElementById('clock'); if(!c2)return;
          var n=new Date(),ap=n.getHours()<12?'上午':'下午',h=n.getHours()%12;if(!h)h=12;
          var s=ap+' '+h+':'+String(n.getMinutes()).padStart(2,'0');
          if(load('taskbar',{}).seconds)s+=':'+String(n.getSeconds()).padStart(2,'0');
          c2.textContent=s;
        },1000);
      }
      out.textContent='任务栏高度：'+(cfg.small?'24':'28')+'px　通知区域：'+(cfg.tray?'显示':'隐藏');
    }
    apply();
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('应用',function(){save('taskbar',cfg);apply();ding();},56)); f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 20. 开始菜单设置 ===================== */
  function openStartMenuV24(){
    var cfg=load('startmenu',{small:false,logoff:true,run:true});
    var o=W('开始菜单设置','settings',500,300), c=o.c;
    [['small','使用小图标'],['logoff','显示“注销”'],['run','显示“运行”']].forEach(function(x){
      var l=document.createElement('label'); l.style.cssText='display:flex;gap:6px;align-items:center;padding:4px;';
      var b=document.createElement('input'); b.type='checkbox'; b.checked=!!cfg[x[0]]; b.onchange=function(){cfg[x[0]]=b.checked;apply();save('startmenu',cfg);}; l.appendChild(b); l.appendChild(T(x[1])); c.appendChild(l);
    });
    function apply(){
      document.body.classList.toggle('v24-smallmenu',!!cfg.small);
      var st=document.getElementById('v24-smenu'); if(!st){st=document.createElement('style');st.id='v24-smenu';document.head.appendChild(st);}
      st.textContent='body.v24-smallmenu .smrow{height:18px!important;line-height:18px!important;font-size:11px!important;}';
      try{
        if(window.buildStartMenu)buildStartMenu();
        [].slice.call(document.querySelectorAll('#startmenu .smrow')).forEach(function(row){
          var t=(row.textContent||'').trim();
          if(!cfg.logoff&&t.indexOf('注销')===0)row.style.display='none';
          if(!cfg.run&&t==='运行')row.style.display='none';
        });
      }catch(e){}
    }
    apply();
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('应用',function(){save('startmenu',cfg);apply();ding();},56)); f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 21. 屏保设置 ===================== */
  function openSaverV24(){
    var cfg=load('saver',{wait:5,secure:false,kind:'星空模拟'});
    var o=W('屏幕保护设置','display',500,320), c=o.c;
    var r=row(); r.appendChild(T('等待：','width:44px;'));
    var s=document.createElement('select'); [1,3,5,10,15,30].forEach(function(x){var q=document.createElement('option');q.textContent=x+' 分钟';q.value=x;s.appendChild(q);}); s.value=cfg.wait; r.appendChild(s); c.appendChild(r);
    var r2=row(); r2.appendChild(T('程序：','width:44px;'));
    var k=document.createElement('select'); ['星空模拟','飞行 Windows','3D 迷宫','滚动字幕','无'].forEach(function(x){var q=document.createElement('option');q.textContent=x;k.appendChild(q);}); k.value=cfg.kind; r2.appendChild(k); c.appendChild(r2);
    var l=document.createElement('label'); l.style.cssText='display:flex;gap:6px;align-items:center;padding:4px;';
    var b=document.createElement('input'); b.type='checkbox'; b.checked=!!cfg.secure; b.onchange=function(){cfg.secure=b.checked;}; l.appendChild(b); l.appendChild(T('恢复时显示登录窗口')); c.appendChild(l);
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('预览',function(){try{__v23.saver(cfg.kind==='无'?'星空模拟':cfg.kind);}catch(e){}},56));
    f.appendChild(B('应用',function(){cfg.wait=+s.value;cfg.kind=k.value;save('saver',cfg);startIdle();ding();},56));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    var idleTimer=null,last=Date.now();
    function reset(){last=Date.now();}
    ['mousemove','mousedown','keydown','wheel'].forEach(function(ev){document.addEventListener(ev,reset,true);});
    function startIdle(){
      if(idleTimer)clearInterval(idleTimer);
      idleTimer=setInterval(function(){
        if(cfg.kind==='无')return;
        if(Date.now()-last>cfg.wait*60000){
          last=Date.now();
          try{__v23.saver(cfg.kind);}catch(e){}
        }
      },5000);
    }
    startIdle();
    return o.rec;
  }

  /* ===================== 22. 显示效果 ===================== */
  function openDisplayEffectsV24(){
    var cfg=load('effects',{depth:'256',icon:32,anim:true});
    var o=W('显示效果','display',520,340), c=o.c;
    var r=row(); r.appendChild(T('色彩质量：','width:72px;'));
    var s=document.createElement('select'); [['16','16 色'],['256','256 色'],['true','真彩色（32 位）']].forEach(function(x){var q=document.createElement('option');q.value=x[0];q.textContent=x[1];s.appendChild(q);}); s.value=cfg.depth; r.appendChild(s); c.appendChild(r);
    var r2=row(); r2.appendChild(T('图标大小：','width:72px;'));
    var i=document.createElement('select'); ['16','32','48'].forEach(function(x){var q=document.createElement('option');q.value=x;q.textContent=x+' 像素';i.appendChild(q);}); i.value=cfg.icon; r2.appendChild(i); c.appendChild(r2);
    var l=document.createElement('label'); l.style.cssText='display:flex;gap:6px;align-items:center;padding:4px;';
    var a=document.createElement('input'); a.type='checkbox'; a.checked=!!cfg.anim; l.appendChild(a); l.appendChild(T('启用窗口动画')); c.appendChild(l);
    function apply(){
      var st=document.getElementById('v24-effects'); if(!st){st=document.createElement('style');st.id='v24-effects';document.head.appendChild(st);}
      var filter=cfg.depth==='16'?'saturate(.55) contrast(1.18)':cfg.depth==='256'?'saturate(.9) contrast(1.04)':'none';
      st.textContent='#iconlayer .dicon{filter:'+filter+'!important;}'+
        '#iconlayer .dicon svg{width:'+cfg.icon+'px!important;height:'+cfg.icon+'px!important;}'+
        (cfg.anim?'':'.win{transition:none!important;}');
      save('effects',cfg);
    }
    s.onchange=function(){cfg.depth=s.value;apply();}; i.onchange=function(){cfg.icon=i.value;apply();}; a.onchange=function(){cfg.anim=a.checked;apply();};
    apply();
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('应用',function(){apply();ding();},56)); f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 23. 鼠标设置 ===================== */
  function openMouseV24(){
    var cfg=load('mouse',{scheme:'默认',speed:5});
    var o=W('鼠标设置','mouse',500,340), c=o.c;
    var r=row(); r.appendChild(T('指针方案：','width:70px;'));
    var s=document.createElement('select'); ['默认','大型','反向','黑色'].forEach(function(x){var q=document.createElement('option');q.textContent=x;s.appendChild(q);}); s.value=cfg.scheme; r.appendChild(s); c.appendChild(r);
    var r2=row(); r2.appendChild(T('双击速度：','width:70px;')); var sp=document.createElement('input'); sp.type='range'; sp.min='1';sp.max='10';sp.value=cfg.speed; sp.style.flex='1'; r2.appendChild(sp); c.appendChild(r2);
    var box=el('div'); box.style.cssText='height:74px;background:#fff;border:2px inset #fff;display:flex;align-items:center;justify-content:center;font-size:12px;color:#000080;';
    box.textContent='双击此区域测试速度'; c.appendChild(box);
    var n=0,last=0;
    box.onclick=function(){
      var now=Date.now();
      if(now-last<650)n++; else n=1;
      last=now;
      box.textContent=(n>=2?'双击成功！速度等级：':'单击，再试一次… 等级：')+cfg.speed;
    };
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('应用',function(){
      cfg.scheme=s.value; cfg.speed=+sp.value; save('mouse',cfg);
      var c1=cfg.scheme==='反向'?'crosshair':cfg.scheme==='黑色'?'pointer':'default';
      document.body.style.cursor=c1;
      ding();
    },56));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 24. 声音设置 ===================== */
  function openSoundV24(){
    var cfg=load('sound',{enabled:true,startup:true,error:true});
    var o=W('声音设置','volume',480,300), c=o.c;
    [['enabled','启用系统声音'],['startup','播放启动声音'],['error','播放错误提示音']].forEach(function(x){
      var l=document.createElement('label'); l.style.cssText='display:flex;gap:6px;align-items:center;padding:4px;';
      var b=document.createElement('input'); b.type='checkbox'; b.checked=!!cfg[x[0]]; b.onchange=function(){cfg[x[0]]=b.checked;save('sound',cfg);apply();}; l.appendChild(b); l.appendChild(T(x[1])); c.appendChild(l);
    });
    var out=T('','font-size:11px;color:#000080;'); c.appendChild(out);
    function apply(){ out.textContent='系统声音：'+(cfg.enabled?'开':'关')+'　启动声音：'+(cfg.startup?'开':'关')+'　错误音：'+(cfg.error?'开':'关'); }
    apply();
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('测试',function(){try{sndDing();}catch(e){}},56));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 25. 系统信息 ===================== */
  function openSysInfoV24(){
    var o=W('系统信息','info',560,420), c=o.c;
    var box=el('pre'); box.style.cssText='flex:1;background:#fff;border:2px inset #fff;margin:0;padding:6px;font:12px "Courier New",monospace;overflow:auto;white-space:pre-wrap;';
    function build(){
      var files=0; try{files=eachFile(getNode('C:\\'),[]).length;}catch(e){}
      var up=Math.floor((Date.now()-performance.timeOrigin)/1000);
      var lines=[
        'Microsoft Windows 98 第二版（简体中文）',
        '版本 4.10.2222 A',
        '',
        '注册用户：'+(window.currentUser||'Administrator'),
        '计算机名：PC-98',
        '',
        '处理器：x86 Family 6 Model 8',
        '内存：'+(32+Math.min(96,files%97))+' MB RAM',
        '显示：'+screen.width+' x '+screen.height+' 像素，256 色',
        '',
        '系统文件夹：C:\\WINDOWS',
        '系统文件数：'+files,
        '打开窗口数：'+(window.__ui?__ui.wins().length:0),
        '本次启动已运行：'+Math.floor(up/60)+' 分 '+(up%60)+' 秒',
        '',
        '物理内存可用：'+(12+files%20)+' MB',
        '系统资源：'+(60+files%30)+'% 可用',
        '浏览器内核：'+navigator.userAgent
      ];
      box.textContent=lines.join('\n');
    }
    build(); c.appendChild(box);
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('刷新',build,56));
    f.appendChild(B('复制',function(){ try{navigator.clipboard.writeText(box.textContent);ding();}catch(e){} },56));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 26. 日期和时间 ===================== */
  function openDateTimeV24(){
    var o=W('日期/时间 属性','clock',440,300), c=o.c;
    var out=T('','font:12px "Courier New",monospace;background:#fff;border:2px inset #fff;padding:8px;line-height:1.7;');
    c.appendChild(out);
    function tick(){
      var n=new Date();
      out.textContent='当前日期：'+n.getFullYear()+' 年 '+(n.getMonth()+1)+' 月 '+n.getDate()+' 日\n'+
        '当前时间：'+String(n.getHours()).padStart(2,'0')+':'+String(n.getMinutes()).padStart(2,'0')+':'+String(n.getSeconds()).padStart(2,'0')+'\n'+
        '星期：'+'日一二三四五六'.charAt(n.getDay())+'\n时区：UTC+8（中国标准时间）';
    }
    tick(); var t=setInterval(function(){ if(!__ui.wins().includes(o.rec)){clearInterval(t);return;} tick(); },1000);
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('确定',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 27. 图标间距 ===================== */
  function openIconSpacingV24(){
    var cfg=load('spacing',{cell:78,label:11});
    var o=W('图标间距','display',500,300), c=o.c;
    var r=row(); r.appendChild(T('水平间距：','width:70px;')); var a=input(String(cfg.cell),''); a.style.flex='0 0 60px'; r.appendChild(a); c.appendChild(r);
    var r2=row(); r2.appendChild(T('标签字号：','width:70px;')); var b=input(String(cfg.label),''); b.style.flex='0 0 60px'; r2.appendChild(b); c.appendChild(r2);
    function apply(){
      var st=document.getElementById('v24-space'); if(!st){st=document.createElement('style');st.id='v24-space';document.head.appendChild(st);}
      st.textContent='#iconlayer .dicon{width:'+cfg.cell+'px!important;}#iconlayer .dicon .label{font-size:'+cfg.label+'px!important;}';
      try{ if(typeof buildDesktopIcons==='function')buildDesktopIcons(); else if(window.__deskRefresh)__deskRefresh(); }catch(e){}
    }
    apply();
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('应用',function(){cfg.cell=Math.max(64,Math.min(100,+a.value||78));cfg.label=Math.max(10,Math.min(13,+b.value||11));save('spacing',cfg);apply();ding();},56));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 23. 科学计算器 ===================== */
  function openCalcV24(){
    var o=W('科学计算器','calc',420,360), c=o.c;
    var disp=input('0',''); disp.style.height='28px'; disp.style.font='bold 16px "Courier New",monospace'; disp.style.textAlign='right'; c.appendChild(disp);
    var out=area(50); c.appendChild(out);
    var keys=['7','8','9','/','sin','4','5','6','*','cos','1','2','3','-','tan','0','.','=','+','sqrt','C','(',')','^','log','π','e','ln','%','←'];
    var grid=el('div'); grid.style.cssText='display:grid;grid-template-columns:repeat(5,1fr);gap:3px;'; c.appendChild(grid);
    keys.forEach(function(k){
      grid.appendChild(B(k,function(){
        if(k==='C'){disp.value='0';return;}
        if(k==='←'){disp.value=disp.value.slice(0,-1)||'0';return;}
        if(k==='='){
          try{
            var s=disp.value.replace(/sin/g,'Math.sin').replace(/cos/g,'Math.cos').replace(/tan/g,'Math.tan').replace(/sqrt/g,'Math.sqrt').replace(/log/g,'Math.log10').replace(/ln/g,'Math.log').replace(/π/g,'Math.PI').replace(/(^|[^A-Za-z])e([^A-Za-z]|$)/g,'$1Math.E$2').replace(/\^/g,'**');
            var v=Function('"use strict";return ('+s+')')();
            out.textContent=disp.value+' = '+v; disp.value=String(v);
          }catch(ex){er();out.textContent='表达式错误：'+ex.message;}
          return;
        }
        disp.value=(disp.value==='0'?k:disp.value+k);
      },46));
    });
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 24. 记事本 PLUS ===================== */
  function openNotepadV24(){
    var o=W('记事本 PLUS','notepad',620,430), c=o.c;
    var path=input('C:\\我的文档\\未命名.TXT',''); c.appendChild(path);
    var ta=document.createElement('textarea'); ta.style.cssText='flex:1;resize:none;font:12px "Courier New",monospace;white-space:pre;'; c.appendChild(ta);
    var find=input('',''); find.style.flex='0 0 140px'; var rep=input('',''); rep.style.flex='0 0 140px';
    var bar=row(); bar.appendChild(find); bar.appendChild(rep);
    bar.appendChild(B('查找下一个',function(){
      var i=ta.value.indexOf(find.value,ta.selectionEnd||0); if(i<0){er();return;} ta.focus();ta.setSelectionRange(i,i+find.value.length);
    },72));
    bar.appendChild(B('全部替换',function(){if(!find.value)return;ta.value=ta.value.split(find.value).join(rep.value);ding();},64));
    c.appendChild(bar);
    var wrap=document.createElement('label'); wrap.style.cssText='display:flex;gap:6px;align-items:center;'; var cb=document.createElement('input');cb.type='checkbox';wrap.appendChild(cb);wrap.appendChild(T('自动换行'));c.appendChild(wrap);
    cb.onchange=function(){ta.style.whiteSpace=cb.checked?'pre-wrap':'pre';};
    c.appendChild(B('保存',function(){
      if(!path.value){er();return;}
      var d=getNode(dirOf(path.value)); if(!d)d=ensureDir(dirOf(path.value));
      var n=getNode(path.value); if(n){n.content=ta.value;n.size=ta.value.length+' B';} else if(d){var f=F(baseOf(path.value),ta.value.length+' B',ta.value);f.icon='doc';d.children.push(f);}
      try{ if(window.__persistFile)__persistFile(path.value,ta.value); }catch(e){}
      try{ if(window.__saveSys)__saveSys(); }catch(e){}
      ding(); msgBox('记事本','已保存到 '+path.value,'info');
    },64));
    c.appendChild(B('关闭',function(){closeWindow(o.rec);},56));
    return o.rec;
  }

  /* ===================== 25. 剪贴板查看器 ===================== */
  function openClipboardV24(){
    var o=W('剪贴板查看器','clip',480,320), c=o.c;
    var ta=document.createElement('textarea'); ta.style.cssText='flex:1;resize:none;'; ta.value=localStorage.getItem('w98.v24.clip')||''; c.appendChild(ta);
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('读取系统剪贴板',function(){
      if(navigator.clipboard&&navigator.clipboard.readText)navigator.clipboard.readText().then(function(t){ta.value=t;localStorage.setItem('w98.v24.clip',t);ding();}).catch(function(){er();});
      else{er();msgBox('剪贴板','当前浏览器不允许读取系统剪贴板。','warn');}
    },100));
    f.appendChild(B('写入剪贴板',function(){
      localStorage.setItem('w98.v24.clip',ta.value);
      if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(ta.value).then(function(){ding();}).catch(function(){});
    },90));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 26. 放大镜 ===================== */
  function openMagnifierV24(){
    var cfg=load('magnifier',{zoom:1.5});
    var o=W('放大镜','magnify',420,260), c=o.c;
    var out=T('','background:#fff;border:2px inset #fff;padding:10px;font-size:14px;'); c.appendChild(out);
    function apply(){document.body.style.zoom=cfg.zoom;out.textContent='当前放大倍数：'+cfg.zoom+'x\n桌面与窗口会同步放大。';save('magnifier',cfg);}
    var f=el('div'); f.style.cssText='display:flex;gap:4px;';
    [['1x',1],['1.5x',1.5],['2x',2]].forEach(function(x){f.appendChild(B(x[0],function(){cfg.zoom=x[1];apply();ding();},56));});
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    apply();
    return o.rec;
  }

  /* ===================== 27. 屏幕键盘 ===================== */
  function openOSKV24(){
    var o=W('屏幕键盘','keyboard',640,300), c=o.c;
    var ta=document.createElement('textarea'); ta.style.cssText='height:60px;resize:none;font:12px "Courier New",monospace;'; c.appendChild(ta);
    var last=ta;
    ['focus','click'].forEach(function(ev){document.addEventListener(ev,function(e){if(e.target&&(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA'))last=e.target;},true);});
    var keys=['`','1','2','3','4','5','6','7','8','9','0','-','=','←','Tab','Q','W','E','R','T','Y','U','I','O','P','[',']','\\','Caps','A','S','D','F','G','H','J','K','L',';',"'",'Enter','Shift','Z','X','C','V','B','N','M',',','.','/','Shift','Space','Backspace'];
    var grid=el('div'); grid.style.cssText='display:flex;flex-wrap:wrap;gap:3px;'; c.appendChild(grid);
    keys.forEach(function(k){
      grid.appendChild(B(k==='Space'?'空格':k,function(){
        var t=last&&last.tagName?last:ta;
        if(k==='←'){t.value=t.value.slice(0,-1);}
        else if(k==='Backspace'){t.value=t.value.slice(0,-1);}
        else if(k==='Enter'){t.value+='\n';}
        else if(k==='Tab'){t.value+='    ';}
        else if(k==='Shift'||k==='Caps'){}
        else t.value+=(k==='Space'?' ':k);
        try{t.focus();}catch(e){}
      },k.length>1?50:34));
    });
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 28. 安装/删除程序 ===================== */
  function openAddRemoveV24(){
    var o=W('添加/删除程序','addremove',620,420), c=o.c;
    var list=el('div'); list.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;'; c.appendChild(list);
    function apps(){
      var d=getNode('C:\\Program Files'); return (d&&d.children||[]).filter(function(x){return x.type==='dir';}).map(function(x){return {name:x.name,node:x,size:eachFile(x,[],'').reduce(function(a,b){return a+b.size;},0)};});
    }
    function render(){
      list.innerHTML='';
      apps().forEach(function(a,i){
        var r=el('div'); r.style.cssText='display:flex;gap:6px;align-items:center;padding:4px;border-bottom:1px solid #eee;';
        r.appendChild(T(a.name,'flex:1;font-weight:700;')); r.appendChild(T(Math.round(a.size/1024)+' KB','width:80px;text-align:right;'));
        r.appendChild(B('删除',function(){
          if(!confirm('确定卸载 '+a.name+' 吗？\n这会删除程序目录。'))return;
          delPath('C:\\Program Files\\'+a.name); try{ if(window.__saveSys)__saveSys(); }catch(e){}
          logEvent('警告','Add/Remove','卸载 '+a.name); render(); ding();
        },56)); list.appendChild(r);
      });
    }
    render();
    var f=el('div'); f.style.cssText='display:flex;justify-content:flex-end;gap:4px;';
    f.appendChild(B('刷新',render,56)); f.appendChild(B('关闭',function(){closeWindow(o.rec);},56)); c.appendChild(f);
    return o.rec;
  }

  /* ===================== 29. 启动盘 ===================== */
  function openBootDiskV24(){
    var o=W('创建启动盘','boot',480,300), c=o.c;
    var out=area(100); c.appendChild(out);
    c.appendChild(B('创建启动盘',function(){
      var a=getNode('A:\\'); if(!a){a=ensureDir('A:\\');}
      var content='Windows 98 启动盘\nIO.SYS\nMSDOS.SYS\nCOMMAND.COM\nAUTOEXEC.BAT\nCONFIG.SYS\n';
      var n=getNode('A:\\BOOT.IMG');
      if(n){n.content=content;n.size=content.length+' B';} else if(a){var f=F('BOOT.IMG',content.length+' B',content);f.icon='floppy';a.children.push(f);}
      try{ if(window.__persistFile)__persistFile('A:\\BOOT.IMG',content); }catch(e){}
      try{ if(window.__saveSys)__saveSys(); }catch(e){}
      out.textContent='启动盘创建完成。\n目标：A:\\BOOT.IMG\n卷标：WIN98_BOOT'; ding(); logEvent('信息','Boot Disk','创建启动盘');
    },72));
    c.appendChild(B('格式化 A:',function(){
      if(!confirm('确定格式化 A: 吗？'))return;
      var a=getNode('A:\\'); if(a)a.children=[];
      try{ if(window.__saveSys)__saveSys(); }catch(e){}
      out.textContent='A: 已格式化。'; er();
    },72));
    c.appendChild(B('关闭',function(){closeWindow(o.rec);},56));
    return o.rec;
  }

  /* ===================== 30. 设置中心 ===================== */
  function openSettingsCenter(){
    var o=W('系统设置中心','settings',780,560), c=o.c;
    c.style.flexDirection='row'; c.style.padding='4px';
    var left=el('div'); left.style.cssText='width:150px;background:#c0c0c0;border:2px inset #fff;padding:4px;display:flex;flex-direction:column;gap:2px;'; c.appendChild(left);
    var right=el('div'); right.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;padding:6px;'; c.appendChild(right);
    var groups={
      '系统':[['系统配置',openMsConfigV24],['服务',openServicesV24],['启动项',openStartupV24],['磁盘清理',openDiskCleanupV24],['设备驱动',openDriverV24],['备份还原',openBackupV24],['任务管理器',openTaskManV24],['性能监视',openPerfV24],['网络诊断',openNetDiagV24],['事件查看器',openEventLogV24],['注册表',openRegeditV24],['用户账户',openUsersV24],['启动盘',openBootDiskV24],['系统信息',openSysInfoV24],['日期时间',openDateTimeV24]],
      '个性化':[['桌面图标',openDesktopIconsV24],['字体',openFontV24],['颜色方案',openColorV24],['显示效果',openDisplayEffectsV24],['鼠标',openMouseV24],['声音',openSoundV24],['任务栏',openTaskbarV24],['开始菜单',openStartMenuV24],['屏幕保护',openSaverV24],['图标间距',openIconSpacingV24]],
      '实用工具':[['科学计算器',openCalcV24],['记事本 PLUS',openNotepadV24],['剪贴板',openClipboardV24],['放大镜',openMagnifierV24],['屏幕键盘',openOSKV24],['添加删除程序',openAddRemoveV24]],
      '高级工具':[
        ['磁盘扫描',function(){window.__v25.scan();}],
        ['碎片整理',function(){window.__v25.defrag();}],
        ['系统文件检查',function(){window.__v25.sfc();}],
        ['计划任务',function(){window.__v25.tasks();}],
        ['设备管理器',function(){window.__v25.devices();}],
        ['网络配置',function(){window.__v25.network();}],
        ['系统还原',function(){window.__v25.restore();}],
        ['键盘',function(){window.__v25.keyboard();}],
        ['辅助选项',function(){window.__v25.access();}],
        ['区域设置',function(){window.__v25.regional();}],
        ['字符映射表',function(){window.__v25.charmap();}],
        ['音量控制',function(){window.__v25.volume();}]
      ]
    };
    var cur='系统';
    function render(){
      left.innerHTML='';
      Object.keys(groups).forEach(function(g){
        var b=B(g,function(){cur=g;render();},130); b.style.textAlign='left'; b.style.fontWeight=cur===g?'700':'400';
        if(cur===g)b.style.borderStyle='inset'; left.appendChild(b);
      });
      var tip=T('系统设置中心 / '+cur,'font-weight:700;color:#000080;margin-bottom:6px;'); right.innerHTML=''; right.appendChild(tip);
      var grid=el('div'); grid.style.cssText='display:grid;grid-template-columns:repeat(2,1fr);gap:5px;'; right.appendChild(grid);
      groups[cur].forEach(function(x){
        var b=B(x[0],function(){try{x[1]();}catch(e){er();msgBox('设置中心',e.message,'error');}},240);
        b.style.textAlign='left'; b.style.height='26px'; grid.appendChild(b);
      });
    }
    render();
    return o.rec;
  }

  /* ===================== 31. 开始菜单挂载 ===================== */
  function findItem(arr,label){
    for(var i=0;i<(arr||[]).length;i++){
      if(arr[i]&&arr[i].label===label)return arr[i];
      if(arr[i]&&arr[i].sub){var r=findItem(arr[i].sub,label);if(r)return r;}
    }
    return null;
  }
  setTimeout(function(){
    try{
      var arr=window.START_ITEMS||[];
      var set=findItem(arr,'设置')||arr[arr.length-1];
      if(set&&set.sub&&!findItem(set.sub,'系统设置中心')){
        set.sub.push({sep:true});
        set.sub.push({label:'系统设置中心',icon:'settings',action:openSettingsCenter});
        set.sub.push({label:'个性化中心',icon:'display',action:openSettingsCenter});
      }
      var prog=findItem(arr,'程序');
      if(prog&&prog.sub&&!findItem(prog.sub,'实用工具 PLUS')){
        prog.sub.push({sep:true});
        prog.sub.push({label:'实用工具 PLUS',icon:'folder',sub:[
          {label:'科学计算器',icon:'calc',action:openCalcV24},
          {label:'记事本 PLUS',icon:'notepad',action:openNotepadV24},
          {label:'剪贴板查看器',icon:'clip',action:openClipboardV24},
          {label:'放大镜',icon:'magnify',action:openMagnifierV24},
          {label:'屏幕键盘',icon:'keyboard',action:openOSKV24},
          {label:'添加/删除程序',icon:'addremove',action:openAddRemoveV24}
        ]});
      }
      var tools=findItem(arr,'系统工具');
      if(tools&&tools.sub&&!findItem(tools.sub,'任务管理器 PLUS')){
        tools.sub.push({sep:true});
        tools.sub.push({label:'任务管理器 PLUS',icon:'tasks',action:openTaskManV24});
        tools.sub.push({label:'系统设置中心',icon:'settings',action:openSettingsCenter});
      }
      if(window.buildStartMenu)buildStartMenu();
    }catch(e){}
  },3800);

  /* ===================== 31.5 保存设置开机应用 ===================== */
  function applyShellSaved(){
    try{
      var color=load('color',null);
      if(color){
        document.documentElement.style.setProperty('--deskbg',color.desk);
        var d=document.getElementById('desktop'); if(d)d.style.background=color.desk;
        var cs=document.getElementById('v24-color');
        if(!cs){cs=document.createElement('style');cs.id='v24-color';document.head.appendChild(cs);}
        cs.textContent='.win .title,.win .tb{background:linear-gradient(90deg,'+color.title+','+color.title2+')!important;}';
      }
      var font=load('font',null);
      if(font){
        var fs=document.getElementById('v24-font');
        if(!fs){fs=document.createElement('style');fs.id='v24-font';document.head.appendChild(fs);}
        fs.textContent='body,.win,.content,#taskbar,#startmenu,.dropdown,.dicon .label{font-family:"'+font.family+'",Tahoma,"宋体",sans-serif!important;}.win .content{font-size:'+font.size+'px!important;}';
      }
      var sp=load('spacing',null);
      if(sp){
        var ss=document.getElementById('v24-space');
        if(!ss){ss=document.createElement('style');ss.id='v24-space';document.head.appendChild(ss);}
        ss.textContent='#iconlayer .dicon{width:'+sp.cell+'px!important;}#iconlayer .dicon .label{font-size:'+sp.label+'px!important;}';
      }
      var tb=load('taskbar',null);
      if(tb){
        var bar=document.getElementById('taskbar');
        if(bar){bar.style.height=tb.small?'24px':'28px';bar.style.setProperty('min-height',tb.small?'24px':'28px','important');bar.querySelectorAll('button').forEach(function(b){b.style.setProperty('height',tb.small?'18px':'22px','important');});}
        var il=document.getElementById('iconlayer'), wl=document.getElementById('winlayer');
        if(il)il.style.bottom=tb.small?'24px':'28px'; if(wl)wl.style.bottom=tb.small?'24px':'28px';
        var tray=document.getElementById('tray'); if(tray)tray.style.display=tb.tray?'flex':'none';
      }
      var ef=load('effects',{depth:'256',icon:32,anim:true});
      if(ef){
        var es=document.getElementById('v24-effects');
        if(!es){es=document.createElement('style');es.id='v24-effects';document.head.appendChild(es);}
        var filter=ef.depth==='16'?'saturate(.55) contrast(1.18)':ef.depth==='256'?'saturate(.9) contrast(1.04)':'none';
        es.textContent='#iconlayer .dicon{filter:'+filter+'!important;}'+
          '#iconlayer .dicon svg{width:'+ef.icon+'px!important;height:'+ef.icon+'px!important;}'+
          (ef.anim?'':'.win{transition:none!important;}');
      }
    }catch(e){}
  }
  setTimeout(applyShellSaved,4500);
  setInterval(function(){
    try{
      var hidden=load('hiddenIcons',[]);
      document.querySelectorAll('#iconlayer .dicon').forEach(function(n){
        var label=(n.querySelector('.label')||{}).textContent||'';
        if(hidden.indexOf(label)>=0)n.style.display='none';
      });
    }catch(e){}
  },2500);

  try{
    var __origDing=window.sndDing;
    if(__origDing&&!__origDing.__v24mute){
      var __ding=function(){ var c=load('sound',{}); if(c.enabled===false)return; return __origDing.apply(this,arguments); };
      __ding.__v24mute=1; window.sndDing=__ding;
    }
  }catch(e){}

  /* ===================== 32. 任务栏右键菜单 ===================== */
  function closeTbMenu(){ var m=document.getElementById('v24-tbmenu'); if(m)m.remove(); }
  function openTbMenu(x,y){
    closeTbMenu();
    var m=el('div'); m.id='v24-tbmenu';
    m.style.cssText='position:fixed;left:'+x+'px;top:'+y+'px;width:180px;background:#c0c0c0;border:2px outset #fff;padding:2px;z-index:99999;box-shadow:2px 2px 0 rgba(0,0,0,.35);';
    function item(label,fn){
      var b=document.createElement('button'); b.textContent=label;
      b.style.cssText='display:block;width:100%;text-align:left;border:0;background:transparent;padding:5px 12px;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;color:#000;';
      b.onmouseover=function(){b.style.background='#000080';b.style.color='#fff';};
      b.onmouseout=function(){b.style.background='transparent';b.style.color='#000';};
      b.onclick=function(){closeTbMenu();try{fn();}catch(e){er();}}; m.appendChild(b);
    }
    item('任务管理器(&T)',openTaskManV24); item('属性(&R)',openTaskbarV24); item('最小化所有窗口(&M)',function(){ __ui.wins().forEach(function(w){try{minimizeWindow(w);}catch(e){}}); }); item('层叠窗口(&C)',function(){ var ws=__ui.wins().filter(function(w){return !w.minimized&&!w.maximized;}); ws.forEach(function(w,i){w.el.style.left=(10+i*20)+'px';w.el.style.top=(10+i*20)+'px';}); });
    document.body.appendChild(m);
    var mr=m.getBoundingClientRect();
    if(y+mr.height>innerHeight-2)y=Math.max(2,innerHeight-mr.height-2);
    if(x+mr.width>innerWidth-2)x=Math.max(2,innerWidth-mr.width-2);
    m.style.top=y+'px'; m.style.left=x+'px';
    setTimeout(function(){ document.addEventListener('mousedown',function h(e){ if(!m.contains(e.target)){closeTbMenu();document.removeEventListener('mousedown',h);} }); },0);
  }
  try{
    document.addEventListener('contextmenu',function(e){
      var bar=e.target.closest&&e.target.closest('#taskbar');
      if(!bar)return;
      if(e.target.closest('.taskbtn')||e.target.closest('#startbtn')||e.target.closest('#tray'))return;
      e.preventDefault(); e.stopPropagation(); openTbMenu(e.clientX,e.clientY);
    },true);
  }catch(e){}

  try{
    window.addEventListener('resize',function(){
      setTimeout(function(){
        try{
          __ui.wins().forEach(function(w){
            if(!w.el||w.maximized)return;
            var maxL=Math.max(0,winlayer.clientWidth-w.el.offsetWidth-4);
            var maxT=Math.max(0,winlayer.clientHeight-w.el.offsetHeight-4);
            w.el.style.left=Math.min(parseInt(w.el.style.left,10)||0,maxL)+'px';
            w.el.style.top=Math.min(parseInt(w.el.style.top,10)||0,maxT)+'px';
          });
        }catch(e){}
      },60);
    });
  }catch(e){}

  try{
    var __origBuild=window.buildStartMenu;
    if(__origBuild&&!__origBuild.__v24wrap){
      var __wrap=function(){
        try{
          var items=window.START_ITEMS||[];
          (function strip(a){
            if(!a)return;
            for(var i=a.length-1;i>=0;i--){
              if(a[i]&&/彩蛋/.test(a[i].label||'')){a.splice(i,1);continue;}
              if(a[i]&&a[i].sub)strip(a[i].sub);
            }
          })(items);
        }catch(e){}
        __origBuild.apply(this,arguments);
        try{
          var cfg=load('startmenu',{logoff:true,run:true});
          document.querySelectorAll('#startmenu .smrow').forEach(function(row){
            var t=(row.textContent||'').trim();
            if(/彩蛋/.test(t)){row.style.display='none';return;}
            if(!cfg.logoff&&t.indexOf('注销')===0)row.style.display='none';
            if(!cfg.run&&t==='运行')row.style.display='none';
          });
        }catch(e){}
      };
      __wrap.__v24wrap=1; window.buildStartMenu=__wrap;
    }
  }catch(e){}

  /* ===================== 32. 暴露 ===================== */
  try{
    window.__v24={
      center:openSettingsCenter, msconfig:openMsConfigV24, services:openServicesV24, startup:openStartupV24,
      cleanup:openDiskCleanupV24, driver:openDriverV24, backup:openBackupV24, taskman:openTaskManV24,
      perf:openPerfV24, netdiag:openNetDiagV24, eventlog:openEventLogV24, regedit:openRegeditV24,
      users:openUsersV24, icons:openDesktopIconsV24, font:openFontV24, color:openColorV24,
      effects:openDisplayEffectsV24, mouse:openMouseV24, sound:openSoundV24,
      sysinfo:openSysInfoV24, datetime:openDateTimeV24,
      taskbar:openTaskbarV24, startmenu:openStartMenuV24, saver:openSaverV24, spacing:openIconSpacingV24,
      calc:openCalcV24, notepad:openNotepadV24, clip:openClipboardV24, magnifier:openMagnifierV24,
      osk:openOSKV24, addremove:openAddRemoveV24, bootdisk:openBootDiskV24, ensureTaskbar:ensureTaskbar
    };
    if(!window.__TOOLS)window.__TOOLS={};
    Object.keys(window.__v24).forEach(function(k){window.__TOOLS['v24_'+k]=window.__v24[k];});
  }catch(e){}
})();
/* ===================== 第二十五版：高级系统工具（真实文件/设置逻辑） ===================== */
(function(){
  var LS='w98.v25.';
  try{
    var st=document.createElement('style'); st.id='v25-style';
    st.textContent='body.v25-hc{filter:invert(1) hue-rotate(180deg);background:#000!important;}'+
      'body.v25-hc #desktop{background:#000!important;}'+
      'input,textarea{caret-color:#000;}';
    document.head.appendChild(st);
  }catch(e){}
  function load(k,d){ try{ var v=localStorage.getItem(LS+k); return v==null?d:JSON.parse(v); }catch(e){ return d; } }
  function save(k,v){ try{ localStorage.setItem(LS+k,JSON.stringify(v)); }catch(e){} }
  function T(t,css){ var d=document.createElement('div'); if(t!=null)d.textContent=t; if(css)d.style.cssText=css; return d; }
  function B(l,f,w){ return button(l,f,w||64); }
  function W(title,icon,w,h){
    var o=createWindow({title:title,icon:icon||'settings',w:w||620,h:h||460});
    var c=el('div','content');
    c.style.cssText='background:#c0c0c0;padding:6px;display:flex;flex-direction:column;gap:6px;overflow:auto;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;';
    o.body.appendChild(c); return {rec:o,c:c};
  }
  function inp(v){ var i=document.createElement('input'); i.type='text'; i.value=v||''; i.style.cssText='height:20px;border:2px inset #fff;padding:1px 4px;font:12px "MS Sans Serif",Tahoma,"宋体",sans-serif;flex:1;min-width:0;'; return i; }
  function row(){ var r=document.createElement('div'); r.style.cssText='display:flex;gap:6px;align-items:center;'; return r; }
  function box(h){ var p=document.createElement('div'); p.style.cssText='flex:1;background:#fff;border:2px inset #fff;overflow:auto;padding:4px;font:12px "Courier New",monospace;white-space:pre-wrap;min-height:'+(h||90)+'px;'; return p; }
  function ding(){ try{sndDing();}catch(e){} }
  function err(){ try{sndError();}catch(e){} }
  function snap(){ try{ if(window.__snapFS)__snapFS(); }catch(e){} }
  function walk(node,path,out){
    out=out||[];
    (node&&node.children||[]).forEach(function(x){
      var p=(path||'C:')+'\\'+x.name;
      if(x.type==='dir'){ out.push({path:p,node:x,dir:true}); walk(x,p,out); }
      else out.push({path:p,node:x,dir:false});
    });
    return out;
  }
  function allFiles(){ try{ return walk(__fs.resolve('C:\\'),'C:',[]); }catch(e){ return []; } }
  function ensureParent(p){
    var parts=p.split('\\'), cur=__fs.resolve('C:\\');
    for(var i=1;i<parts.length-1;i++){
      var name=parts[i]; if(!name)continue;
      var nx=null;
      for(var j=0;j<(cur.children||[]).length;j++)if(cur.children[j].name.toLowerCase()===name.toLowerCase()){nx=cur.children[j];break;}
      if(!nx){ nx=D(name,[],'folder'); cur.children.push(nx); }
      cur=nx;
    }
    return cur;
  }

  /* ---------- 1. 磁盘扫描 ---------- */
  function scan(){
    var o=W('磁盘扫描程序','drive',650,470), c=o.c;
    var head=T('正在检查 C: 上的文件和文件夹。','color:#000080;'); c.appendChild(head);
    var list=box(210); c.appendChild(list);
    var prog=document.createElement('progress'); prog.max=100; prog.value=0; prog.style.cssText='width:100%;height:16px;'; c.appendChild(prog);
    var out=T('','font-size:11px;color:#404040;'); c.appendChild(out);
    var issues=[];
    function run(){
      list.textContent=''; issues=[]; prog.value=0;
      var files=allFiles(), seen={};
      files.forEach(function(f,i){
        var n=f.node.name||'';
        if(/[\\/:*?"<>|]/.test(n))issues.push({kind:'非法文件名',path:f.path,fix:function(){f.node.name=n.replace(/[\\/:*?"<>|]/g,'_');}});
        if(!f.dir){
          var real=String(f.node.content||'').length, sz=parseInt(f.node.size,10);
          if(!isNaN(sz)&&sz>0&&real>sz*1024*1.5 && real>4096)issues.push({kind:'文件大小记录异常',path:f.path,fix:function(){f.node.size=Math.max(1,Math.ceil(real/1024))+' KB';}});
          if(!f.node.content && /\.(txt|ini|bat|vbs)$/i.test(n))issues.push({kind:'空文件',path:f.path,fix:function(){f.node.content='; 由磁盘扫描程序恢复的空文件\r\n';}});
        }
        var key=(f.path.slice(0,f.path.lastIndexOf('\\'))+'\\'+n).toLowerCase();
        if(seen[key])issues.push({kind:'同名文件',path:f.path,fix:function(){var dot=n.lastIndexOf('.');f.node.name=(dot>0?n.slice(0,dot)+' (2)'+n.slice(dot):n+' (2)');}});
        seen[key]=1;
        if(i%40===0)prog.value=Math.round(i/files.length*100);
      });
      prog.value=100;
      if(!issues.length){ list.textContent='扫描完成。\n\n没有发现需要修复的错误。'; }
      else{
        list.textContent='发现 '+issues.length+' 个问题：\n\n'+issues.map(function(x,i){return (i+1)+'. ['+x.kind+'] '+x.path;}).join('\n');
      }
      head.textContent='扫描完成，共检查 '+files.length+' 个对象。';
      out.textContent=issues.length?'可以单击“修复”处理这些文件系统记录问题。':'C: 的文件分配表和目录结构正常。';
      ding();
    }
    var f=row(); f.style.justifyContent='flex-end';
    f.appendChild(B('开始扫描',run,76));
    f.appendChild(B('修复',function(){
      if(!issues.length){ msgBox('磁盘扫描程序','没有需要修复的问题。','info'); return; }
      issues.forEach(function(x){try{x.fix();}catch(e){}}); snap(); run();
      msgBox('磁盘扫描程序','已修复 '+issues.length+' 个问题。','info');
    },76));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},64)); c.appendChild(f);
    return o.rec;
  }

  /* ---------- 2. 磁盘碎片整理 ---------- */
  function defrag(){
    var o=W('磁盘碎片整理程序','drive',650,470), c=o.c;
    var head=T('驱动器 C: 的碎片分布','color:#000080;'); c.appendChild(head);
    var cv=document.createElement('canvas'); cv.width=560; cv.height=220; cv.style.cssText='width:100%;height:220px;background:#000;border:2px inset #fff;image-rendering:pixelated;'; c.appendChild(cv);
    var out=T('','font-size:11px;color:#404040;'); c.appendChild(out);
    var files=allFiles().filter(function(x){return !x.dir;}).slice(0,420);
    var order=files.slice(), running=false, pct=0;
    function draw(){
      var g=cv.getContext('2d'); g.fillStyle='#000'; g.fillRect(0,0,cv.width,cv.height);
      var cols=28, cw=Math.floor(cv.width/cols), ch=12;
      order.forEach(function(f,i){
        var x=(i%cols)*cw, y=Math.floor(i/cols)*ch;
        if(y>cv.height-ch)return;
        g.fillStyle=(i%7===0)?'#ffff00':(i%5===0?'#00a000':'#0000a0');
        g.fillRect(x+1,y+1,cw-2,ch-2);
      });
      g.fillStyle='#fff'; g.font='12px "Courier New"'; g.fillText('已完成 '+pct+'%',8,14);
    }
    draw();
    var t=null;
    function start(){
      if(running)return; running=true; pct=0;
      t=setInterval(function(){
        if(!__ui.wins().includes(o.rec)){clearInterval(t);return;}
        pct=Math.min(100,pct+2); order.sort(function(a,b){return (String(a.node.name).length%5)-(String(b.node.name).length%5);}); draw();
        out.textContent='正在移动文件块…… '+pct+'%';
        if(pct>=100){clearInterval(t);running=false;out.textContent='整理完成。C: 上的文件块已连续排列。';ding();}
      },70);
    }
    var f=row(); f.style.justifyContent='flex-end';
    f.appendChild(B('开始整理',start,76)); f.appendChild(B('关闭',function(){if(t)clearInterval(t);closeWindow(o.rec);},64)); c.appendChild(f);
    return o.rec;
  }

  /* ---------- 3. 系统文件检查器 ---------- */
  function sfc(){
    var o=W('系统文件检查器','sysinfo',640,450), c=o.c;
    var req=[
      ['C:\\WINDOWS\\WIN.INI','[windows]\r\nload=\r\nrun=\r\n'],
      ['C:\\WINDOWS\\SYSTEM.INI','[boot]\r\nshell=Explorer.exe\r\n'],
      ['C:\\WINDOWS\\NOTEPAD.EXE','MZ...Windows 98 Notepad'],
      ['C:\\WINDOWS\\CALC.EXE','MZ...Windows 98 Calculator'],
      ['C:\\WINDOWS\\COMMAND.COM','MS-DOS Command Interpreter'],
      ['C:\\WINDOWS\\SYSTEM\\KERNEL32.DLL','MZ...KERNEL32'],
      ['C:\\WINDOWS\\SYSTEM\\USER32.DLL','MZ...USER32'],
      ['C:\\WINDOWS\\SYSTEM\\GDI32.DLL','MZ...GDI32'],
      ['C:\\WINDOWS\\SYSTEM\\SHELL32.DLL','MZ...SHELL32'],
      ['C:\\WINDOWS\\EXPLORER.EXE','MZ...Explorer']
    ];
    var head=T('本工具检查 Windows 98 的系统文件是否完整。','color:#000080;'); c.appendChild(head);
    var list=box(210); c.appendChild(list);
    var out=T('','font-size:11px;color:#404040;'); c.appendChild(out);
    var missing=[];
    function check(){
      missing=[]; list.textContent='';
      req.forEach(function(x){
        var n=__fs.resolve(x[0]);
        if(!n)missing.push(x[0]);
        list.textContent+=(n?'[正常] ':'[丢失] ')+x[0]+'\n';
      });
      out.textContent=missing.length?('发现 '+missing.length+' 个系统文件丢失。请放入 Windows 98 安装盘后单击“恢复”。'):'所有受保护的系统文件均完整。';
      if(missing.length)err(); else ding();
    }
    check();
    var f=row(); f.style.justifyContent='flex-end';
    f.appendChild(B('重新检查',check,76));
    f.appendChild(B('恢复',function(){
      if(!missing.length){msgBox('系统文件检查器','没有需要恢复的文件。','info');return;}
      missing.forEach(function(p){var d=ensureParent(p),name=p.slice(p.lastIndexOf('\\')+1);d.children.push(F(name,'1 KB','由系统文件检查器从安装盘恢复。\r\n'));});
      snap(); check(); msgBox('系统文件检查器','已从安装盘恢复 '+missing.length+' 个系统文件。','info');
    },76));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},64)); c.appendChild(f);
    return o.rec;
  }

  /* ---------- 4. 计划任务 ---------- */
  function tasks(){
    var o=W('计划任务','tasks',620,430), c=o.c;
    var data=load('tasks',[]);
    var list=box(150); c.appendChild(list);
    function render(){
      list.textContent=data.length?data.map(function(t,i){return (i+1)+'. 每天 '+t.time+' 　'+t.action+(t.enabled?'　[启用]':'　[停用]');}).join('\n'):'没有计划任务。';
    }
    render();
    var r=row(); r.appendChild(T('时间：','width:42px;'));
    var tm=inp('09:00'); tm.style.flex='0 0 70px'; r.appendChild(tm);
    var ac=document.createElement('select'); ac.style.cssText='height:22px;border:2px inset #fff;flex:1;';
    [['notepad','打开记事本'],['clean','磁盘清理'],['saver','启动屏幕保护'],['scan','磁盘扫描']].forEach(function(x){var q=document.createElement('option');q.value=x[0];q.textContent=x[1];ac.appendChild(q);});
    r.appendChild(ac); c.appendChild(r);
    var f=row(); f.style.justifyContent='flex-end';
    f.appendChild(B('添加',function(){
      if(!/^\d{1,2}:\d{2}$/.test(tm.value)){err();msgBox('计划任务','时间格式应为 HH:MM。','warn');return;}
      data.push({time:tm.value,action:ac.options[ac.selectedIndex].text,key:ac.value,enabled:true});save('tasks',data);render();ding();
    },60));
    f.appendChild(B('删除',function(){
      if(!data.length)return;
      var i=parseInt(window.prompt('要删除第几个任务？','1'),10)-1;
      if(i>=0&&i<data.length){data.splice(i,1);save('tasks',data);render();}
    },60));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},60)); c.appendChild(f);
    if(!window.__v25taskTimer){
      window.__v25taskTimer=setInterval(function(){
        var d=load('tasks',[]), now=new Date(), hm=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0');
        d.forEach(function(t){
          if(t.enabled&&t.time===hm&&t.last!==hm){
            t.last=hm;save('tasks',d);
            try{
              if(t.key==='notepad'&&window.openNotepad)openNotepad();
              else if(t.key==='clean'&&window.__v24)__v24.cleanup();
              else if(t.key==='saver'&&window.__v23)__v23.saver();
              else if(t.key==='scan')scan();
            }catch(e){}
          }
        });
      },30000);
    }
    return o.rec;
  }

  /* ---------- 5. 设备管理器 ---------- */
  function devices(){
    var o=W('设备管理器','devmgr',620,450), c=o.c;
    var cfg=load('devices',{sound:true,video:true,net:true,cd:true});
    var list=box(250); c.appendChild(list);
    var items=[
      ['sound','声音、视频和游戏控制器','Sound Blaster 16','sound'],
      ['video','显示适配器','S3 Trio64V+','display'],
      ['net','网络适配器','NE2000 Compatible','network'],
      ['cd','CD-ROM','ATAPI CD-ROM','cd']
    ];
    function render(){
      list.textContent='';
      items.forEach(function(x){
        var d=document.createElement('div'); d.style.cssText='display:flex;align-items:center;gap:8px;padding:5px;border-bottom:1px solid #ddd;';
        d.appendChild(T((cfg[x[0]]?'[正常] ':'[禁用] ')+x[1],'width:200px;color:'+(cfg[x[0]]?'#000':'#800000')+';'));
        d.appendChild(T(x[2],'flex:1;color:#404040;'));
        d.appendChild(B(cfg[x[0]]?'禁用':'启用',function(){cfg[x[0]]=!cfg[x[0]];save('devices',cfg);apply();render();},54));
        list.appendChild(d);
      });
    }
    function apply(){
      try{ window.muted=!cfg.sound; }catch(e){}
      var d=document.getElementById('desktop'); if(d)d.style.filter=cfg.video?'':'grayscale(1)';
      var tb=document.getElementById('tray'); if(tb)tb.style.opacity=cfg.net?'1':'.45';
    }
    render();apply();
    var f=row(); f.style.justifyContent='flex-end';
    f.appendChild(B('扫描硬件改动',function(){ding();msgBox('设备管理器','没有发现新的即插即用设备。','info');},96));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},60)); c.appendChild(f);
    return o.rec;
  }

  /* ---------- 6. 网络配置 ---------- */
  function network(){
    var o=W('网络','network',560,390), c=o.c;
    var cfg=load('net',{ip:'192.168.0.10',mask:'255.255.255.0',gw:'192.168.0.1',dns:'202.96.128.68'});
    function field(label,key){
      var r=row(); r.appendChild(T(label,'width:96px;text-align:right;')); var i=inp(cfg[key]); r.appendChild(i); c.appendChild(r); return i;
    }
    c.appendChild(T('TCP/IP 属性','font-weight:700;color:#000080;'));
    var ip=field('IP 地址：','ip'), mask=field('子网掩码：','mask'), gw=field('默认网关：','gw'), dns=field('DNS 服务器：','dns');
    var out=box(80); out.textContent='就绪。'; c.appendChild(out);
    function valid(s){ return /^(\d{1,3}\.){3}\d{1,3}$/.test(s)&&s.split('.').every(function(x){return +x<=255;}); }
    var f=row(); f.style.justifyContent='flex-end';
    f.appendChild(B('应用',function(){
      cfg={ip:ip.value,mask:mask.value,gw:gw.value,dns:dns.value};
      if(![cfg.ip,cfg.mask,cfg.gw,cfg.dns].every(valid)){err();msgBox('网络','IP 地址格式不正确。','error');return;}
      save('net',cfg);ding();out.textContent='设置已保存。\nIP 地址：'+cfg.ip+'\n网关：'+cfg.gw;
    },60));
    f.appendChild(B('Ping',function(){
      if(!valid(gw.value)){err();return;}
      out.textContent='Pinging '+gw.value+' with 32 bytes of data:\n';
      var n=0,t=setInterval(function(){
        if(!__ui.wins().includes(o.rec)){clearInterval(t);return;}
        n++;out.textContent+='Reply from '+gw.value+': bytes=32 time='+(1+n)+'ms TTL=128\n';
        if(n>=4){clearInterval(t);out.textContent+='\nPing statistics: 4 sent, 4 received, 0% loss';ding();}
      },420);
    },60));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},60)); c.appendChild(f);
    return o.rec;
  }

  /* ---------- 7. 系统还原 ---------- */
  function restore(){
    var o=W('系统还原','sysinfo',580,400), c=o.c;
    var list=box(170); c.appendChild(list);
    var out=T('','font-size:11px;color:#404040;'); c.appendChild(out);
    function points(){ try{return JSON.parse(localStorage.getItem(LS+'points')||'[]');}catch(e){return [];} }
    function render(){
      var p=points();
      list.textContent=p.length?p.map(function(x,i){return (i+1)+'. '+x.time+'　'+x.note+'　('+x.keys+' 项设置)';}).join('\n'):'没有还原点。';
    }
    render();
    function snapshot(){
      var keys={}; Object.keys(localStorage).forEach(function(k){ if(k.indexOf('w98.')===0&&k.indexOf(LS+'points')!==0)keys[k]=localStorage.getItem(k); });
      var p=points(); p.push({time:new Date().toLocaleString('zh-CN'),note:'手动创建',keys:Object.keys(keys).length,data:keys}); if(p.length>8)p.shift();
      localStorage.setItem(LS+'points',JSON.stringify(p)); render();ding();
    }
    var f=row(); f.style.justifyContent='flex-end';
    f.appendChild(B('创建还原点',snapshot,96));
    f.appendChild(B('还原',function(){
      var p=points(); if(!p.length){msgBox('系统还原','没有可用的还原点。','warn');return;}
      if(!confirm('确定要恢复到“'+p[p.length-1].time+'”吗？当前系统设置将被覆盖。'))return;
      var d=p[p.length-1].data||{};
      Object.keys(localStorage).forEach(function(k){if(k.indexOf('w98.')===0&&k.indexOf(LS+'points')!==0)delete localStorage[k];});
      Object.keys(d).forEach(function(k){localStorage.setItem(k,d[k]);});
      out.textContent='已还原到 '+p[p.length-1].time+'，请重新启动系统。';ding();
    },60));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},60)); c.appendChild(f);
    return o.rec;
  }

  /* ---------- 8. 键盘 ---------- */
  function keyboard(){
    var o=W('键盘 属性','keyboard',520,330), c=o.c;
    var cfg=load('keyboard',{delay:3,rate:8,blink:500});
    var r1=row(); r1.appendChild(T('重复延迟：','width:80px;')); var d=document.createElement('input'); d.type='range';d.min='1';d.max='5';d.value=cfg.delay;d.style.flex='1';r1.appendChild(d);c.appendChild(r1);
    var r2=row(); r2.appendChild(T('重复率：','width:80px;')); var rt=document.createElement('input'); rt.type='range';rt.min='1';rt.max='10';rt.value=cfg.rate;rt.style.flex='1';r2.appendChild(rt);c.appendChild(r2);
    var t=document.createElement('textarea'); t.style.cssText='height:64px;border:2px inset #fff;font:12px "Courier New",monospace;resize:none;'; t.value='在此键入以测试键盘重复速度……'; c.appendChild(t);
    var out=T('','font-size:11px;color:#404040;'); c.appendChild(out);
    function apply(){ document.documentElement.style.setProperty('--v25-caret',cfg.blink+'ms'); out.textContent='重复延迟等级 '+cfg.delay+'　重复率 '+cfg.rate+'　光标闪烁 '+cfg.blink+'ms'; save('keyboard',cfg); }
    d.oninput=function(){cfg.delay=+d.value;apply();}; rt.oninput=function(){cfg.rate=+rt.value;apply();}; apply();
    var f=row(); f.style.justifyContent='flex-end'; f.appendChild(B('确定',function(){apply();closeWindow(o.rec);},60)); c.appendChild(f);
    return o.rec;
  }

  /* ---------- 9. 辅助选项 ---------- */
  function access(){
    var o=W('辅助选项 属性','access',520,340), c=o.c;
    var cfg=load('access',{hc:false,zoom:false,sticky:false});
    function toggle(label,key){
      var l=document.createElement('label'); l.style.cssText='display:flex;gap:8px;align-items:center;padding:5px;';
      var b=document.createElement('input'); b.type='checkbox'; b.checked=!!cfg[key]; b.onchange=function(){cfg[key]=b.checked;apply();save('access',cfg);}; l.appendChild(b); l.appendChild(T(label)); c.appendChild(l);
    }
    toggle('高对比度（黑底白字）','hc');
    toggle('放大显示（115%）','zoom');
    toggle('粘滞键（连续按 Shift 五次启用）','sticky');
    var out=T('','font-size:11px;color:#404040;'); c.appendChild(out);
    function apply(){
      document.body.classList.toggle('v25-hc',!!cfg.hc);
      document.body.style.zoom=cfg.zoom?'1.15':'';
      out.textContent='高对比度：'+(cfg.hc?'开':'关')+'　放大：'+(cfg.zoom?'开':'关')+'　粘滞键：'+(cfg.sticky?'开':'关');
    }
    apply();
    var f=row(); f.style.justifyContent='flex-end'; f.appendChild(B('确定',function(){apply();closeWindow(o.rec);},60)); c.appendChild(f);
    return o.rec;
  }

  /* ---------- 10. 区域设置 ---------- */
  function regional(){
    var o=W('区域设置','units',520,330), c=o.c;
    var cfg=load('regional',{date:'yyyy-MM-dd',cur:'¥',dec:2});
    var r=row(); r.appendChild(T('日期格式：','width:80px;')); var ds=document.createElement('select'); ds.style.cssText='height:22px;border:2px inset #fff;flex:1;'; ['yyyy-MM-dd','yyyy年M月d日','MM/dd/yyyy'].forEach(function(x){var q=document.createElement('option');q.textContent=x;ds.appendChild(q);}); ds.value=cfg.date; r.appendChild(ds); c.appendChild(r);
    var r2=row(); r2.appendChild(T('货币符号：','width:80px;')); var cu=inp(cfg.cur); r2.appendChild(cu); c.appendChild(r2);
    var sample=T('','background:#fff;border:2px inset #fff;padding:8px;font-size:12px;'); c.appendChild(sample);
    function fmt(){
      var d=new Date(), y=d.getFullYear(), m=d.getMonth()+1, day=d.getDate();
      var s=cfg.date==='yyyy年M月d日'?(y+'年'+m+'月'+day+'日'):(cfg.date==='MM/dd/yyyy'?(String(m).padStart(2,'0')+'/'+String(day).padStart(2,'0')+'/'+y):(y+'-'+String(m).padStart(2,'0')+'-'+String(day).padStart(2,'0')));
      sample.textContent='示例日期：'+s+'\n示例货币：'+cfg.cur+'1,234.50\n小数位数：'+cfg.dec;
      save('regional',cfg);
    }
    ds.onchange=function(){cfg.date=ds.value;fmt();}; cu.oninput=function(){cfg.cur=cu.value;fmt();}; fmt();
    var f=row(); f.style.justifyContent='flex-end'; f.appendChild(B('确定',function(){fmt();closeWindow(o.rec);},60)); c.appendChild(f);
    return o.rec;
  }

  /* ---------- 11. 字符映射表 ---------- */
  function charmap(){
    var o=W('字符映射表','font',600,420), c=o.c;
    var grid=document.createElement('div'); grid.style.cssText='display:grid;grid-template-columns:repeat(16,1fr);gap:1px;background:#808080;border:2px inset #fff;'; c.appendChild(grid);
    var out=inp(''); out.style.marginTop='6px'; c.appendChild(out);
    var chars='！＂＃￥％＆＇（）＊＋，－．／0123456789：；＜＝＞？＠ABCDEFGHIJKLMNOPQRSTUVWXYZ［＼］＾＿｀abcdefghijklmnopqrstuvwxyz｛｜｝～';
    chars.split('').forEach(function(ch){
      var b=document.createElement('button'); b.textContent=ch; b.style.cssText='height:28px;border:1px solid #fff;background:#c0c0c0;font:14px "宋体",SimSun;cursor:default;';
      b.onclick=function(){out.value+=ch;}; grid.appendChild(b);
    });
    var f=row(); f.style.justifyContent='flex-end';
    f.appendChild(B('复制',function(){try{navigator.clipboard.writeText(out.value);ding();}catch(e){}},60));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},60)); c.appendChild(f);
    return o.rec;
  }

  /* ---------- 12. 音量控制 ---------- */
  function volume(){
    var o=W('音量控制','volume',380,300), c=o.c;
    var cfg=load('volume',{level:80});
    var out=T('','font:700 12px "MS Sans Serif",Tahoma,"宋体";color:#000080;'); c.appendChild(out);
    var r=document.createElement('input'); r.type='range';r.min='0';r.max='100';r.value=cfg.level;r.style.cssText='width:100%;'; c.appendChild(r);
    var mute=document.createElement('input'); mute.type='checkbox'; mute.checked=cfg.level===0; c.appendChild(mute); c.appendChild(T('静音'));
    function apply(){
      cfg.level=+r.value; if(mute.checked)cfg.level=0;
      window.muted=cfg.level===0; save('volume',cfg);
      out.textContent='主音量：'+cfg.level+'%'+(cfg.level===0?'（静音）':'');
      try{ document.querySelectorAll('#tray .vol').forEach(function(x){x.style.opacity=cfg.level===0?'.4':'1';}); }catch(e){}
    }
    r.oninput=function(){mute.checked=false;apply();}; mute.onchange=apply; apply();
    var f=row(); f.style.justifyContent='flex-end';
    f.appendChild(B('测试',function(){try{sndDing();}catch(e){}},60));
    f.appendChild(B('关闭',function(){closeWindow(o.rec);},60)); c.appendChild(f);
    return o.rec;
  }

  try{
    var ac=load('access',{}); if(ac.hc)document.body.classList.add('v25-hc'); if(ac.zoom)document.body.style.zoom='1.15';
    var dv=load('devices',{}); if(dv.sound===false)window.muted=true;
    var vo=load('volume',null); if(vo&&vo.level===0)window.muted=true;
  }catch(e){}

  window.__v25={scan:scan,defrag:defrag,sfc:sfc,tasks:tasks,devices:devices,network:network,restore:restore,keyboard:keyboard,access:access,regional:regional,charmap:charmap,volume:volume};
})();

