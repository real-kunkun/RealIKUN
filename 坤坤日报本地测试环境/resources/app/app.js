/* 3.0.0：数据不再放 localStorage，改由主进程写入 todo-data.json。
   渲染层只认 window.todoAPI.loadData / saveData，结构定义见 data-layer.js。 */
var api=window.todoAPI||null;
var S={todos:[],ideas:[],ledger:[],moodLog:[],moodPick:0,
       journal:"",journals:[],settings:{motion:true,autoStart:false,keepRunning:false,navOrder:[]},seeded:false,
       planDays:{},goalLog:[],lastPlanDay:''};
var $=function(s,r){return (r||document).querySelector(s);};
var ce=function(t,c){var e=document.createElement(t);if(c)e.className=c;return e;};
/* 保存节流：界面上连续操作（拖拽、连点）只落一次盘。
   落盘是异步的：写盘期间又改了数据不能直接丢掉（以前会丢，最后一下改动要等
   下一次 save 或关窗才落盘），改成「标记 dirty，写完立刻补一次」。 */
var saveTimer=null,saveInFlight=false,saveDirty=false;
function persist(){
  if(!api||!api.saveData)return;
  clearTimeout(saveTimer);
  saveTimer=setTimeout(flushSave,120);
}
function flushSave(){
  if(!api||!api.saveData)return;
  if(saveInFlight){saveDirty=true;return;}
  saveInFlight=true;
  var settled=function(){
    saveInFlight=false;
    if(saveDirty){saveDirty=false;flushSave();}
  };
  try{
    var p=api.saveData(JSON.parse(JSON.stringify(S)));
    if(p&&p.then)p.then(settled,settled);
    else settled();
  }catch(e){settled();}
}
function save(){persist();}

/* ═══ v8 计划/目标历史：跨天归档 ═══════════════════════════
   启动时（以及跨零点后每分钟）检查：把上次归档日的计划与目标各存一份快照。
   今日任务：已完成的移出轨道，未完成的顺延到今天；
   阶段性任务：长期项，不移动不清除，快照照常写（planDays[k].goals 保留，
   兼容 3.0.1 老数据；历史页 11-19 起改读 goalLog 事件流水，不再展示快照）。
   多天没打开时，中间几天没有快照 —— 文件里只有最后状态，不伪造历史。 */
function rollPlanDay(){
  if(!S.planDays||typeof S.planDays!=='object')S.planDays={};
  if(!Array.isArray(S.goalLog))S.goalLog=[];
  var tk=dayKey(TODAY());
  if(!S.lastPlanDay){S.lastPlanDay=tk;return true;}
  if(S.lastPlanDay===tk)return false;
  var list=S.todos.filter(function(x){return x.hor==='today';});
  var goals=S.todos.filter(function(x){return x.hor!=='today';});
  if(list.length||goals.length){
    S.planDays[S.lastPlanDay]={
      items:list.map(function(x){return {t:x.t,k:x.k,note:x.note,done:!!x.done};}),
      done:list.filter(function(x){return x.done;}).length,total:list.length,
      goals:goals.map(function(x){return {t:x.t,k:x.k,note:x.note,done:!!x.done,hor:x.hor};}),
      goalDone:goals.filter(function(x){return x.done;}).length,goalTotal:goals.length
    };
  }
  S.todos=S.todos.filter(function(x){return x.hor!=='today'||!x.done;});
  S.lastPlanDay=tk;
  return true;
}
function logGoal(t,hor,action){
  if(!Array.isArray(S.goalLog))S.goalLog=[];
  S.goalLog.unshift({ts:Date.now(),t:t,hor:hor,action:action});
  if(S.goalLog.length>300)S.goalLog.length=300;
}
var GOAL_ACT={added:'加入',done:'完成',undone:'取消完成',removed:'删掉'};
window.addEventListener('beforeunload',function(){
  if(!api||!api.saveData)return;
  clearTimeout(saveTimer);
  try{api.saveData(JSON.parse(JSON.stringify(S)));}catch(e){}
});

/* 日期工具：日历、打卡、演示数据共用，必须在顶层 */
function dayKey(d){return d.getFullYear()+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+String(d.getDate()).padStart(2,'0');}
function TODAY(){var d=new Date();return new Date(d.getFullYear(),d.getMonth(),d.getDate());}
function shiftDay(base,n){return new Date(base.getFullYear(),base.getMonth(),base.getDate()+n);}

/* 【一次性清理历史演示数据 · 11-17】
   历史版本新装用户被旧的演示数据逻辑灌过 12 条假待办 / 3 条灵感 / 4 个假习惯 /
   7 笔假账（含 30 天前的「兼职稿费」，是「第 31 天练习」的来源）/ 2 条假心情。
   即使当初灌数据的逻辑已经删掉，这些已落盘的数据也不会自己消失。
   本函数只删「标题 / 金额 / 文本完全匹配种子特征」的条目 —— 用户改过的、或后来
   自己新建的同名条目一律不动（A 方案：精确匹配，宁可留一半也不误删）。
   执行完打 demoCleaned 标记，之后启动不再运行。
   练习天数 practiceDayNo() 是动态从最早数据算的，删掉假账本后自动回第 1 天。 */
function cleanLegacyDemo(){
  if(S.demoCleaned)return false;
  var TD=['完成季度 OKR 复盘','晨间日报手帐','准备季度汇报 PPT','读《认知觉醒》1 章',
    '健身 40 分钟','记账今日支出','回复合作邮件','灵感墙贴一张','整理项目文档',
    '学习 React 新特性','读完《认知觉醒》','提升团队协作效率'];
  var ID=['做一个 ikun 主题的开屏动画','周报模板化，省半小时','周末拍组练习室 vlog'];
  var LG=['早餐|-18','打车|-24','咖啡|-28','超市采购|-86','午饭|-32','工资入账|8000','兼职稿费|600'];
  var MD=['今天练完球心情很好，投进了三个三分。','PPT 改到第三版还是不满意，有点烦。'];
  function strip(arr,keys,field){
    if(!Array.isArray(arr)||!keys.length)return;
    var out=arr.filter(function(x){return keys.indexOf(String(x&&x[field]!=null?x[field]:''))<0;});
    if(out.length!==arr.length){arr.length=0;Array.prototype.push.apply(arr,out);}
  }
  strip(S.todos,TD,'t');
  strip(S.ideas,ID,'t');
  strip(S.moodLog,MD,'t');
  if(Array.isArray(S.ledger)){
    var keep=S.ledger.filter(function(x){return LG.indexOf(String(x&&x.d)+'|'+String(x&&x.a))<0;});
    if(keep.length!==S.ledger.length){S.ledger.length=0;Array.prototype.push.apply(S.ledger,keep);}
  }
  S.demoCleaned=1;
  return true;   /* 标记本身也要落盘，所以无论是否真删了东西都要 save 一次 */
}

/* HTML 转义：引号也要转 —— 这个函数的输出还会出现在 title="..." 这类属性里，
   名字里带一个半角引号就能把属性截断（排版错乱，极端情况还能注入标签）。
   非字符串（数字 / null）统一先转字符，别让 .replace 抛错。 */
function esc(s){
  return String(s==null?'':s).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
  });
}

/* 视图切换 + 入场动画重播。
   旧实现用 `void vb.offsetWidth` 强制同步布局来重启动画，每次切视图都会卡一帧；
   display:none → block 本来就会自动重播 CSS 动画，这里改用 Web Animations API 显式重播，
   全程不读布局属性，避免 forced synchronous layout。 */
function replayViewAnim(){
  var vb=document.querySelector('.view.on');if(!vb||typeof vb.getAnimations!=='function')return;
  vb.getAnimations().forEach(function(a){try{a.cancel();a.play();}catch(e){}});
}
function switchView(v){
  document.body.classList.remove('shoot-frozen');   // 真实切换视图 → 解冻篮球，允许新选中项正常投篮
  document.querySelectorAll('.view').forEach(function(x){x.classList.toggle('on',x.dataset.view===v);});
  document.querySelectorAll('[data-go]').forEach(function(b){b.classList.toggle('on',b.dataset.go===v);});
  replayViewAnim();
}
document.querySelectorAll('[data-go]').forEach(function(b){b.addEventListener('click',function(){switchView(b.dataset.go);});});

/* 待办 */
/* 11-25 用户给的删除按钮（Uiverse 展开式）：墨黑圆点 + 垃圾桶图标，
   悬停时横向拉开成橙红药丸、图标放大并下移滑出、文字从上方落进来。
   机制/时长/位移全部照原码，只把颜色换成本子的墨黑与球场橙。
   外面套一个固定尺寸的 .delslot 槽：按钮在槽里靠右锚定，展开只往左长，
   不会把旁边的金额、关闭按钮挤跑。 --db 是唯一尺寸源（圆直径）。 */
var DEL_ICO='<svg class="delbtn-ico" viewBox="0 0 448 512" aria-hidden="true">'+
  '<path d="M135.2 17.7L128 32H32C14.3 32 0 46.3 0 64S14.3 96 32 96H416c17.7 0 32-14.3 32-32s-14.3-32-32-32H320l-7.2-14.3C307.4 6.8 296.3 0 284.2 0H163.8c-12.1 0-23.2 6.8-28.6 17.7zM416 128H32L53.2 467c1.6 25.3 22.6 45 47.9 45H346.9c25.3 0 46.3-19.7 47.9-45L416 128z"/></svg>';
function delBtnHTML(slotCls,attr,label){
  return '<span class="delslot '+(slotCls||'')+'">'+
    '<button class="delbtn" type="button"'+(attr?' '+attr:'')+' aria-label="'+(label||'删除')+'">'+DEL_ICO+'</button></span>';
}
var KLAB={imp:["重要","imp"],daily:["日常","daily"],heavy:["重点","heavy"]};
/* FLIP 补位用的稳定 id：挂在 it 对象上（WeakMap），不写进存储 —— 3.0.1 老用户的数据文件一字节不动。
   重排前后靠它认出「同一张卡」，才能算出该从哪儿滑到哪儿。 */
var _todoIds=new WeakMap(),_todoIdSeq=0;
function todoId(it){if(!_todoIds.has(it))_todoIds.set(it,'c'+(++_todoIdSeq));return _todoIds.get(it);}
/* 11-25 用户定：卡片完成走单击圆圈（无 400ms 按住），点一下就走 toggleTodo 的原完成动画。 */
var CHK_SVG='<svg viewBox="0 0 42 42" aria-hidden="true">'+
  '<circle class="base" cx="21" cy="21" r="16"></circle>'+
  '<circle class="prog" cx="21" cy="21" r="16"></circle>'+
  '<path class="tick" d="M13 21.2l5.2 5.2L29 15.6"></path>'+
  '</svg>';
/* 分组头折叠箭头：右向折线，折叠时 rotate(-90) 变下向。 */
var GRP_CARET_SVG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+
  '<path d="M9 6l6 6-6 6"></path>'+
  '</svg>';
/* 11-25 用户最终定：纵向行式列表 + 进行中/历史/已完成分组。
   · 一行一条：完成圆圈 + 等级标签 + 标题 + 备注摘要。行尾的箭头和垃圾桶按截图要求去掉了，
     整行点开「任务详情」（跟工作日报详情同一套 view 弹窗）：标题/备注/等级在那儿改，
     删除也放在详情里（带二次确认），列表上不留会误触的入口。
   · 列表高度永远稳定：没有就地浮层，不会盖住下面几行，也不会有按钮被面板挡住。 */
function tcard(it){
  var c=ce('div','tcard'+(it.done?' done':''));
  c.dataset.cid=todoId(it);
  var k=KLAB[it.k]||KLAB.daily;
  c.innerHTML=
      /* 悬停洗色层（Uiverse 那两枚滑入的圆放这里，自己 overflow:hidden 按圆角裁，行本身不裁 → 完成动画飞出去的大拇指不会被切） */
      '<span class="hwash" aria-hidden="true"></span>'+
      '<button class="cbtn'+(it.done?' done':'')+'" type="button" aria-label="'+(it.done?'取消完成':'点一下完成')+'">'+CHK_SVG+'</button>'+
      '<div class="acc-head" role="button" tabindex="0" title="点开看这件的详情">'+
        '<span class="acc-tag '+k[1]+'">'+k[0]+'</span>'+
        '<span class="acc-ttl">'+esc(it.t)+'</span>'+
        '<span class="acc-desc">'+(it.note?esc(it.note):'还没写备注')+'</span>'+
      '</div>';
  /* 点行（含键盘 Enter / 空格）打开任务详情：标题、备注、等级都在那儿改 */
  var head=c.querySelector('.acc-head');
  head.addEventListener('click',function(){showTodoDetail(it);});
  head.addEventListener('keydown',function(e){
    if(e.key==='Enter'||e.key===' '){e.preventDefault();showTodoDetail(it);}
  });
  /* 完成圆圈：单击直接完成/取消，沿用 toggleTodo 原流程（小手星 + 跳跃 + 沉到已完成组）。 */
  c.querySelector('.cbtn').addEventListener('click',function(e){e.stopPropagation();toggleTodo(it,c);});
  return c;
}
/* 分组头：进行中 / 历史 / 已完成，点一下折叠。
   11-25 用户定：不要后面的统计数字（数字挤在右侧像表格），标签文字也调小。 */
function groupHead(label,cls,collapsed){
  var h=ce('div','grp-head '+(cls||'')+(collapsed?' collapsed':''));
  h.innerHTML='<span class="grp-caret" aria-hidden="true">'+GRP_CARET_SVG+'</span><span class="grp-label">'+label+'</span>';
  h.setAttribute('role','button');h.setAttribute('tabindex','0');
  function toggle(){
    var on=h.classList.toggle('collapsed');
    var body=h.nextElementSibling;
    if(body&&body.classList.contains('grp-body'))body.classList.toggle('grp-hide',on);
  }
  h.addEventListener('click',toggle);
  h.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle();}});
  return h;
}
function updateStats(){
  $('#ideaCnt').textContent=S.ideas.length+' 张';
  paintHolidayCard();
}
/* 空轨道提示：没有卡片时给一句引导，避免看着像加载失败 */
function emptyTrack(txt){var d=ce('div','track-empty');d.textContent=txt;return d;}
/* ══ 任务 tab + 两行网格分页 ══
   一屏 6 张（2 行 × 3 列），超过 6 张按页切。轨道不滚，箭头改成翻页按钮。
   页码按列表维护，切阶段/切 tab/增删改后重置到第一页。 */
var PAGE_SIZE=6;
var pageState={today:0,hor:0};
function pageOf(list,key){
  /* 11-25 方案 C+D：纵向行式列表，全部任务一次显示，靠 .main 纵向滚动；
     不再分页。保留 {page,pages} 结构让翻页/滚轮回调无需改动（pages 恒为 1）。 */
  return {items:list,page:0,pages:1};
}
function paintPage(tr,carousel,pg){
  tr.innerHTML='';
  if(!pg.items.length)tr.appendChild(emptyTrack(tr.id==='todayTrack'?'今天还未开团 · 点「＋ 来一段」记一条':'目标还未开团 · 点「＋ 加一个」'));
  else{
    /* 方案 D 分组：进行中 / 历史 / 已完成。
       · 进行中 = 今天录入且未完成
       · 历史   = 之前日期录入、今天仍未完成的（跨天顺延下来的），仅今日待办有此组
       · 已完成 = done 的，收起不占视线
       pg.items 已经过 doneLast（未完成在前、完成在后），这里再按日期切一刀。 */
    var isToday=tr.id==='todayTrack';
    var tk=dayKey(TODAY());
    var open=[],hist=[],done=[];
    pg.items.forEach(function(x){
      if(x.done)done.push(x);
      else if(isToday&&x.d&&x.d<tk)hist.push(x);
      else open.push(x);
    });
    if(open.length){
      tr.appendChild(groupHead('进行中','g-open',false));
      var ob=ce('div','grp-body');open.forEach(function(it){ob.appendChild(tcard(it));});tr.appendChild(ob);
    }
    if(hist.length){
      tr.appendChild(groupHead('历史','g-hist',false));
      var hb=ce('div','grp-body');hist.forEach(function(it){hb.appendChild(tcard(it));});tr.appendChild(hb);
    }
    if(done.length){
      tr.appendChild(groupHead('已完成','g-done',true));
      var db=ce('div','grp-body grp-hide');done.forEach(function(it){db.appendChild(tcard(it));});tr.appendChild(db);
    }
  }
  if(carousel){
    var prev=carousel.querySelector('.prev'),next=carousel.querySelector('.next');
    if(prev)prev.disabled=pg.page<=0;
    if(next)next.disabled=pg.page>=pg.pages-1;
  }
}
/* 11-25 用户定：卡片可长按拖动换位，顺序永久记住 —— 所以渲染直接用 S.todos 数组顺序，
   不再按完成状态重排。filter 返回新数组、不污染原数据；拖动落位时重排的就是数组本身。
   连带：完成任务不再自动沉底，就地变绿划线（顺序完全由用户拖的说了算）。 */
/* 11-20 方向一：两个池子取代「今日 / 短·中·长」。
   今日待办 = hor==='today'；长期目标 = 其余所有 hor（老数据的 short/mid/long 自动归位，
   一个字节都不用迁移）。边界只在这里定义一次，渲染/翻页/新增都复用。 */
/* 11-25 用户定：完成的任务自动沉到同组末尾，未完成之间仍保持 S.todos 数组顺序（拖动顺序不丢）。
   稳定排序——只重排渲染视图，不改底层数组，取消完成后自然回到未完成区。 */
function doneLast(list){
  return list.filter(function(x){return !x.done;}).concat(list.filter(function(x){return !!x.done;}));
}
function todayTodos(){return doneLast(S.todos.filter(function(x){return x.hor==='today';}));}
function goalTodos(){return doneLast(S.todos.filter(function(x){return x.hor!=='today';}));}
function renderTodos(){
  var tr=$('#todayTrack');
  if(tr)paintPage(tr,tr.closest('.carousel'),pageOf(todayTodos(),'today'));
  renderHorTodos();
  updateStats();
}
function renderHorTodos(){
  var tr=$('#horTrack');if(!tr)return;
  paintPage(tr,tr.closest('.carousel'),pageOf(goalTodos(),'hor'));
}
/* 切当前 tab：today | hor。偏好不落盘（下次打开默认今日） */
function setTaskTab(tab){
  if(tab!=='today'&&tab!=='hor')tab='today';
  /* 页签改成 radio + label 后，程序化切换必须把 radio 的 checked 一起改：
     glider 的位置只认 :checked，不认 .on 类，漏了就会「面板换了、滑块没动」。 */
  document.querySelectorAll('.todo-tabs input[type=radio]').forEach(function(r){r.checked=(r.dataset.tab===tab);});
  document.querySelectorAll('.todo-tab').forEach(function(b){
    var on=b.dataset.tab===tab;
    b.classList.toggle('on',on);b.setAttribute('aria-selected',on?'true':'false');
  });
  document.querySelectorAll('.todo-panel').forEach(function(p){p.classList.toggle('on',p.dataset.panel===tab);});
}
/* glider 是 CSS 里 1/3 等分宽的滑块，位置完全由 :checked 决定，
   不再需要 JS 量按钮宽度（旧的 placeTabSlider 是空函数，11-18 已删）。 */
/* label 点击 → 对应 radio 的 change；键盘方向键切换也走 change。 */
document.querySelectorAll('.todo-tabs input[type=radio]').forEach(function(r){
  r.addEventListener('change',function(){if(r.checked)setTaskTab(r.dataset.tab);});
});
function toggleTodo(it,card){
  it.done=!it.done;
  if(it.hor!=='today')logGoal(it.t,it.hor,it.done?'done':'undone');
  save();
  updateStats();
  /* 11-25 用户定：完成自动沉底（doneLast 稳定排序）；未完成之间保留拖动顺序。
     完成动画保留小手星 + 跳跃（820ms），播完重建为 done 态并沉到末尾。 */
  var grid=card?card.closest('.task-grid'):null;
  var canAnim=!!(card&&card.animate&&grid&&
    !document.body.classList.contains('no-motion')&&
    !(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches));
  if(it.done&&card&&canAnim){
    showDoneBurst(card);                                /* 小手星 + 820ms 跳跃，在真实的原卡上 */
    /* 不挂 onfinish —— replayViewAnim 的 cancel() 会吞掉它；用独立 setTimeout。
       到点若卡片已不在轨道（切走/翻页/开备注重建了 DOM），直接 renderTodos 兜底。 */
    setTimeout(function(){
      if(!grid.contains(card)){renderTodos();return;}
      renderTodos();                                    /* 就地重建为 done 态，位置不变 */
    },840);
  }else{
    /* 取消完成 / 无动画环境：下一个 tick 重建，让 done 态先落到 DOM 上。 */
    setTimeout(function(){renderTodos();},0);
  }
}
/* 长按完成：小手 + 星从卡片头上弹出，卡片抬一下、抖两抖再落回（不再弹底部 toast） */
var HAND_SVG='<svg viewBox="0 0 24 24" aria-hidden="true">'+
  '<path d="M7 10.2v8.3h10.1a2 2 0 0 0 1.96-1.6l1.2-6.1a1.55 1.55 0 0 0-1.52-1.84H13.4V5.2A2.1 2.1 0 0 0 11.3 3.1c-.5 0-.96.29-1.17.75L7 10.2Z" fill="var(--court)" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/>'+
  '<path d="M4 10.2h3v8.3H4a1.05 1.05 0 0 1-1.05-1.05v-6.2A1.05 1.05 0 0 1 4 10.2Z" fill="var(--paper)" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/>'+
  '</svg>';
var STAR_SVG='<svg viewBox="0 0 24 24" aria-hidden="true">'+
  '<path d="M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.6Z" fill="var(--lilac)" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round"/>'+
  '</svg>';
function showDoneBurst(card){
  var old=card.querySelector('.done-burst');if(old)old.remove();
  var b=ce('div','done-burst');b.setAttribute('aria-hidden','true');
  b.innerHTML='<span class="db-hand">'+HAND_SVG+'</span><span class="db-star">'+STAR_SVG+'</span>';
  card.appendChild(b);
  setTimeout(function(){if(b.parentNode)b.remove();},1200);
  if(document.body.classList.contains('no-motion'))return;
  if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  if(!card.animate)return;
  /* 蓄力压扁 → 跳起（逆时针倾斜，右上角比左上角高）→ 落地压扁缓冲 → 小回弹 → 再落定
     落地不再一帧归位，用 squash & stretch 两段缓冲，看起来有重量 */
  card.style.zIndex=6;
  var anim=card.animate([
    {transform:'translateY(0) rotate(0deg) scale(1,1)',offset:0,easing:'cubic-bezier(.3,.9,.4,1)'},
    {transform:'translateY(3px) rotate(0deg) scale(1.025,.975)',offset:.09,easing:'cubic-bezier(.2,.85,.3,1)'},
    {transform:'translateY(-27px) rotate(-2.8deg) scale(.985,1.02)',offset:.42,easing:'cubic-bezier(.45,0,.75,.45)'},
    {transform:'translateY(0) rotate(0deg) scale(1.06,.93)',offset:.66,easing:'cubic-bezier(.2,.85,.35,1)'},
    {transform:'translateY(-7px) rotate(-.9deg) scale(.99,1.015)',offset:.79,easing:'cubic-bezier(.4,0,.75,.5)'},
    {transform:'translateY(0) rotate(0deg) scale(1.02,.98)',offset:.89,easing:'cubic-bezier(.3,.9,.4,1)'},
    {transform:'translateY(-1.5px) rotate(-.2deg) scale(1,1)',offset:.95},
    {transform:'translateY(0) rotate(0deg) scale(1,1)',offset:1}
  ],{duration:820,fill:'none'});
  anim.onfinish=function(){card.style.zIndex='';};
  anim.oncancel=function(){card.style.zIndex='';};
}

/* 右栏「下个假期」：全部从 holidays.js 的离线数据算，不联网。
   ① 把放假日按「连续块」合并成一次次假期；② 今天正在假期里 → 显示还剩几天；
   ③ 不在假期里 → 显示距下一个假期几天、这中间还要上几天班；
   ④ 进度条＝从上一个假期结束走到今天，越满越近。 */
function paintHolidayCard(now){
  var daysEl=$('#holDays');if(!daysEl)return;
  var map=(window.CN_HOLI&&window.CN_HOLI.map)||null;
  var DAY=86400000;
  function setCard(n,unit,name,note,pct){
    daysEl.textContent=n;
    var u=$('#holUnit');if(u)u.textContent=unit;
    var nm=$('#holName');if(nm)nm.textContent=name;
    var nt=$('#holNote');if(nt)nt.textContent=note;
    var fg=$('#holFg');if(fg)fg.style.width=Math.max(0,Math.min(100,pct||0))+'%';
  }
  function parse(k){var p=k.split('.');return new Date(+p[0],+p[1]-1,+p[2]);}
  function keyOf(d){return d.getFullYear()+'.'+('0'+(d.getMonth()+1)).slice(-2)+'.'+('0'+d.getDate()).slice(-2);}
  if(!map){setCard('—','天后','未收录','假期数据没覆盖到这一年',0);return;}

  var ks=Object.keys(map).filter(function(k){return map[k].k==='rest';}).sort();
  var blocks=[],i,d,last;
  for(i=0;i<ks.length;i++){
    d=parse(ks[i]);
    last=blocks[blocks.length-1];
    if(last&&(d-last.to)===DAY){last.to=d;}
    else blocks.push({from:d,to:d,name:map[ks[i]].n||''});
  }

  /* 传进来的日期先归零（只比日期不比时刻），不传就用今天 */
  var t=now||TODAY(),inb=null,next=null,prev=null;
  t=new Date(t.getFullYear(),t.getMonth(),t.getDate());
  blocks.forEach(function(b){
    if(t>=b.from&&t<=b.to)inb=b;
    else{
      if(b.from>t&&(!next||b.from<next.from))next=b;
      if(b.to<t&&(!prev||b.to>prev.to))prev=b;
    }
  });

  /* 正在假期里：大字改成「还剩几天」，进度条直接拉满 */
  if(inb){
    var left=Math.round((inb.to-t)/DAY)+1;
    var len0=Math.round((inb.to-inb.from)/DAY)+1;
    setCard(left,'天',inb.name+' · '+len0+' 天',
      left>1?('假期还剩 '+left+' 天'):'今天最后一天，收心',100);
    return;
  }
  if(!next){setCard('—','天后','未收录','假期数据没覆盖到这一年',0);return;}

  var dd=Math.round((next.from-t)/DAY);
  var len=Math.round((next.to-next.from)/DAY)+1;
  /* 中间还要上几天班：周一到周五算班，碰上调休补班日加回来、碰上放假日本来就不算 */
  var work=0,c=shiftDay(t,1);
  while(c<next.from){
    var mk=map[keyOf(c)],wd=c.getDay();
    if(mk){if(mk.k==='work')work++;}
    else if(wd>=1&&wd<=5)work++;
    c=shiftDay(c,1);
  }
  var pct=0;
  if(prev){
    var total=(next.from-prev.to)/DAY;
    if(total>0)pct=(t-prev.to)/DAY/total*100;
  }
  var note=dd===1?'明天就放假啦':(work>0?('中间还要上 '+work+' 天班'):'假期就在眼前');
  setCard(dd,'天后',next.name+' · '+len+' 天',note,pct);
}
/* 灵感 */
function renderIdeas(){
  var n=$('#notes');n.innerHTML='';
  S.ideas.forEach(function(it,idx){
    var d=ce('div','note');d.innerHTML='<span class="pin"></span><div class="tx">'+esc(it.t)+'</div>'+delBtnHTML('x','','删除这张便签')+'';
    d.querySelector('.x').addEventListener('click',function(){confirmDelete('确定撕掉这张灵感吗？',function(){S.ideas.splice(idx,1);save();renderIdeas();renderTodos();});});
    n.appendChild(d);
  });
}

/* 记账 */
var ledF='all';
function renderLedger(){
  var l=$('#ledgerList');l.innerHTML='';var sum=0,shown=0;
  var groups={};
  S.ledger.forEach(function(e,idx){
    if(ledF==='in'&&e.a<0)return;
    if(ledF==='out'&&e.a>0)return;
    sum+=e.a;shown++;
    var dt=e.ts?new Date(e.ts):new Date();
    var mk=dt.getFullYear()+'.'+String(dt.getMonth()+1).padStart(2,'0');
    (groups[mk]=groups[mk]||[]).push({e:e,idx:idx});
  });
  Object.keys(groups).sort().reverse().forEach(function(mk){
    var gh=ce('div','ledger-group');gh.innerHTML='<div class="lg-head">'+mk+' 月</div>';
    groups[mk].forEach(function(o){
      var e=o.e,idx=o.idx;
      var r=ce('div','ledger-row');
      r.innerHTML='<div class="d">'+esc(e.d)+'</div><div class="a '+(e.a<0?'out':'in')+'">'+(e.a<0?'-':'+')+'¥'+Math.abs(e.a)+'</div>'+delBtnHTML('x flow','','删除这笔账目')+'';
      r.querySelector('.x').addEventListener('click',function(){confirmDelete('确定删除这笔账目吗？',function(){S.ledger.splice(idx,1);save();renderLedger();});});
      gh.appendChild(r);
    });
    l.appendChild(gh);
  });
  if(!shown)l.innerHTML='<div class="s-empty">这个筛选下还没有记录 💸</div>';
  $('#ledTotal').textContent='¥'+sum.toLocaleString();
  renderLedgerStats();
}

/* 记账统计 + 历史（补在流水卡下方） */
function ledMonthKey(ts){var d=new Date(ts);return d.getFullYear()+'.'+String(d.getMonth()+1).padStart(2,'0');}
function renderLedgerStats(){
  var byM={};
  S.ledger.forEach(function(e){
    var k=ledMonthKey(e.ts);
    var g=byM[k]=byM[k]||{in:0,out:0,n:0};
    if(e.a<0)g.out+=-e.a;else g.in+=e.a;
    g.n++;
  });
  var t=TODAY(),cur=ledMonthKey(t.getTime()),g=byM[cur]||{in:0,out:0,n:0};
  var net=g.in-g.out,days=t.getDate();
  var fmt=function(n){return '¥'+Math.round(n).toLocaleString();};
  $('#statMonth').textContent=cur;
  $('#statIn').textContent=fmt(g.in);
  $('#statOut').textContent=fmt(g.out);
  $('#statNet').textContent=(net<0?'-':'')+fmt(Math.abs(net));
  var avg=days?g.out/days:0;
  $('#ledTip').textContent='日均支出 '+fmt(avg)+' · 共 '+g.n+' 笔';
  /* 近 6 个月支出柱 */
  var max=1,keys=[];
  for(var i=5;i>=0;i--){
    var d=new Date(t.getFullYear(),t.getMonth()-i,1),k=ledMonthKey(d.getTime());
    keys.push(k);max=Math.max(max,(byM[k]||{out:0}).out);
  }
  $('#ledBars').innerHTML=keys.map(function(k,i){
    var out=(byM[k]||{out:0}).out,pct=Math.round(out/max*100);
    return '<i'+(i===5?' class="td"':'')+' title="'+k+' 支出 '+fmt(out)+'"><b style="height:'+pct+'%"></b></i>';
  }).join('');
  /* 历史：按月倒序 */
  var hist=Object.keys(byM).sort().reverse().slice(0,8).map(function(k){
    var x=byM[k],n=x.in-x.out;
    return '<div class="hist-row"><span class="dt">'+k+'</span>'+
      '<span class="em">收 '+fmt(x.in)+' · 支 '+fmt(x.out)+'</span>'+
      '<span class="n" style="color:'+(n<0?'var(--court-d)':'#2c8576')+'">'+(n<0?'-':'+')+fmt(Math.abs(n))+'</span></div>';
  }).join('');
  $('#ledHist').innerHTML=hist||'<div class="s-empty">还没有历史 🗂</div>';
}
var ledFilter=$('#ledFilter');
if(ledFilter)ledFilter.querySelectorAll('button').forEach(function(b){b.addEventListener('click',function(){ledF=b.dataset.f;ledFilter.querySelectorAll('button').forEach(function(x){x.classList.toggle('on',x===b);});renderLedger();});});

/* 心情 */
var FACE=['😞','😕','😐','🙂','😄'];
function renderMood(){
  var n=(S.moodLog||[]).length;
  if($('#footMood'))$('#footMood').textContent=n?n+' 篇':'还没写';
  renderMoodPick();renderMoodLog();
}

/* 今天的心情：选脸 + 写一段 + 存进心情日记 */
function renderMoodPick(){
  var p=$('#moodPick');if(!p)return;
  p.innerHTML='';
  FACE.forEach(function(f,i){
    var b=ce('button',S.moodPick===i+1?'on':'');
    b.type='button';b.textContent=f;b.title='心情 '+f;
    b.addEventListener('click',function(){S.moodPick=i+1;save();renderMoodPick();});
    p.appendChild(b);
  });
  if($('#moodSaved'))$('#moodSaved').textContent='已记 '+S.moodLog.length+' 篇 · 心情存本机不上传';
}

function showMoodDetail(it){
  var d=new Date(it.ts),wd=['日','一','二','三','四','五','六'][d.getDay()];
  var dateStr=d.getFullYear()+'.'+(d.getMonth()+1)+'.'+d.getDate()+' 周'+wd;
  var html='<div class="jview-date">'+esc(dateStr)+' <span>'+FACE[(it.m||3)-1]+'</span></div>'+
    '<div class="jview-text">'+esc(it.t)+'</div>'+
    '<div class="jview-acts">'+
      ''+delBtnHTML('','data-md-del','删掉这篇心情日记')+''+
    '</div>';
  openModal('心情日记详情',{view:true,viewHtml:html});
  var del=modalView.querySelector('[data-md-del]');
  if(del)del.addEventListener('click',function(){
    confirmDelete('删掉这篇心情日记？',function(){
      var i=S.moodLog.indexOf(it);if(i>-1)S.moodLog.splice(i,1);
      save();closeModal();renderMoodLog();
      if($('#footMood'))$('#footMood').textContent=S.moodLog.length+' 篇';
      toast('已删除这篇心情日记 🗑️');
    });
  });
}
/* 日报正文结构：静态一层 + 滚动一层（里面放两段相同正文，位移 -50% 正好一段，首尾接得上）。
   时长按字数给（约 0.18s/字，≈80px/s），短文不至于一闪而过。
   编辑完正文必须用这个函数重刷（别直接写 textContent）—— 一覆盖就把滚动层抹掉，
   这条日报就再也滚不起来了，重开应用才恢复。 */
function journalBodyHTML(text){
  var txt=esc(text||'');
  var dur=Math.max(6,Math.round((text||'').length*0.18));
  return '<span class="jb-static">'+txt+'</span>'+
    '<span class="jb-run" aria-hidden="true" style="--jb-dur:'+dur+'s"><span>'+txt+'</span><span>'+txt+'</span></span>';
}
/* 右侧「查看详情」箭头，日报与心情两个列表共用 */
var ARROW_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 13h11.17l-4.88 4.88c-.39.39-.39 1.03 0 1.42s1.02.39 1.41 0l6.59-6.59a.996.996 0 0 0 0-1.41l-6.58-6.6a.996.996 0 1 0-1.41 1.41L16.17 11H5c-.55 0-1 .45-1 1s.45 1 1 1"/></svg>';
function renderMoodLog(){
  var l=$('#moodLog');if(!l)return;
  l.innerHTML='';
  $('#moodLogCnt').textContent=S.moodLog.length+' 篇';
  if(!S.moodLog.length){l.innerHTML='<div class="s-empty">还没有心情日记，写一条试试 🌈</div>';return;}
  S.moodLog.slice().sort(function(a,b){return b.ts-a.ts;}).forEach(function(it){
    var d=new Date(it.ts),wd=['日','一','二','三','四','五','六'][d.getDay()];
    /* 日期格式与工作日报一致：2026.11.16 + 周x */
    var ds=d.getFullYear()+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+String(d.getDate()).padStart(2,'0');
    var r=ce('div','jrow');
    r.innerHTML='<span class="jrow-fill"></span>'+
      '<div class="jdate">'+esc(ds)+'<span class="wd">周'+wd+'</span></div>'+
      '<div class="jbody">'+FACE[(it.m||3)-1]+' '+esc(it.t)+'</div>'+
      '<div class="jacts"><button class="jarrow" type="button" aria-label="查看这篇心情日记"><span class="jarrow-sq">'+ARROW_SVG+'</span></button></div>';
    r.querySelector('.jarrow').addEventListener('click',function(e){e.stopPropagation();showMoodDetail(it);});
    l.appendChild(r);
  });
}
var saveMoodBtn=$('#saveMood');
if(saveMoodBtn)saveMoodBtn.addEventListener('click',function(){
  var ta=$('#moodText'),v=ta.value.trim();
  if(!v){toast('写点什么再存吧 ✍️');return;}
  S.moodLog.unshift({ts:Date.now(),m:S.moodPick||3,t:v});
  /* 顺手把今天的心情格也点成这个脸 */
  save();ta.value='';renderMood();
  toast('心情日记已存 🌈');
});

/* 日报 · 历史列表 */
function todayJKey(){var d=new Date(),wd=['日','一','二','三','四','五','六'][d.getDay()];
  return d.getFullYear()+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+String(d.getDate()).padStart(2,'0')+' 周'+wd;}
function makeEntry(text,key){
  text=(text||'').replace(/\r/g,'');
  var m=text.match(/^(\d{4}\.\d{2}\.\d{2} 周[日一二三四五六])\s*\n?/);
  if(m){if(!key)key=m[1];text=text.slice(m[0].length);}
  return {date:key||todayJKey(),text:text,ts:Date.now()};
}
function renderJournals(enterTs){
  var l=$('#journalList');l.innerHTML='';
  S.journals.forEach(function(it,idx){
    var r=ce('div','jrow run'+(enterTs&&it.ts===enterTs?' enter':''));
    /* 详情里改了正文要回头改这一行，靠 ts 认人（index 会随增删变化，ts 不会） */
    r.dataset.ts=it.ts;
    r.setAttribute('role','button');
    r.setAttribute('tabindex','0');
    r.setAttribute('aria-label','查看这条日报详情');
    var p=it.date.split(' ');
    r.innerHTML='<div class="jdate">'+esc(p[0]||it.date)+'<span class="wd">'+(p[1]||'')+'</span></div>'+
      '<div class="jbody">'+journalBodyHTML(it.text)+'</div>';
    /* 11-25 用户定：行尾按钮去掉，整行（正文）点一下就看详情。
       正在拖选文字复制时不要抢这一下，否则一选字就弹窗。 */
    r.addEventListener('click',function(){
      var sel=window.getSelection();
      if(sel&&String(sel).length&&r.contains(sel.anchorNode))return;
      showJournalDetail(it);
    });
    r.addEventListener('keydown',function(e){
      if(e.key==='Enter'||e.key===' '){e.preventDefault();showJournalDetail(it);}
    });
    l.appendChild(r);
  });
  $('#journalCnt').textContent=S.journals.length+' 篇';
}
/* 日报不再预置示例（11-18 移除）：
   这里原来会往空列表里塞 3 条假的「2026.08.xx」日报。两个问题：
   ① 数据是异步取回的，取回后 S.journals 会被文件内容整体覆盖，这几条实际上只闪一下
      —— 只有读盘失败时才真的留在界面上、再被下一次 save 写进文件；
   ② 假日期会把「练习第 N 天」算到 3 个月前。
   新装 / 删空一律保持空白。旧版的单字符串 journal 字段由 data-layer 归一化时丢弃，
   不需要在这里并入。 */
if(!S.journals)S.journals=[];
$('#journal').value='';
renderJournals();
$('#saveJournal').addEventListener('click',function(){
  var v=$('#journal').value.trim();if(!v){toast('还没写呢 ✍️');return;}
  var p=$('#jPanel');p.classList.add('sending');setTimeout(function(){p.classList.remove('sending');},300);
  var e=makeEntry(v);S.journals.unshift(e);save();renderJournals(e.ts);
  $('#journal').value='';$('#journalSaved').textContent='已存入本机 · '+todayJKey();
  toast('存好了 📓');
});

/* 11-25 用户定：统计卡换成日报式输入框，写一条任务，下面两个按钮决定落今日/长期。
   数据结构与旧「加号弹窗」完全一致（todos.unshift + logGoal + save），老用户数据无缝兼容。 */
function quickAddTask(hor){
  var ti=$('#taskQuickTitle'),inp=$('#taskQuickInput');
  if(!ti||!inp)return;
  /* 11-25 再定：标题与备注分成两个框 —— 标题必填（它就是任务名），备注可留空。 */
  var v=ti.value.trim(),nv=inp.value.trim();
  if(!v){toast('先写个标题');ti.focus();return;}
  S.todos.unshift({t:v,k:'daily',note:nv,done:false,hor:hor,d:dayKey(TODAY())});
  if(hor!=='today')logGoal(v,hor,'added');
  save();renderTodos();renderIdeas();paintHolidayCard();
  ti.value='';inp.value='';
  setTaskTab(hor==='today'?'today':'hor');
  toast(hor==='today'?'已加进今日任务 ✦':'已加进长期目标 🎯');
}
(function(){
  var t=$('#taskQuickToday'),g=$('#taskQuickGoal');
  if(t)t.addEventListener('click',function(){quickAddTask('today');});
  if(g)g.addEventListener('click',function(){quickAddTask('goal');});
  var ti=$('#taskQuickTitle');
  if(ti)ti.addEventListener('keydown',function(e){
    if(e.key==='Enter'){e.preventDefault();quickAddTask('today');}
  });
  var inp=$('#taskQuickInput');
  if(inp)inp.addEventListener('keydown',function(e){
    if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();quickAddTask('today');}
  });
})();

/* 轮播箭头：任务轨道改两行网格后不滚，箭头按页切；其余视图仍用 scrollBy */
document.querySelectorAll('.carousel').forEach(function(c){
  var prev=c.querySelector('.prev'),next=c.querySelector('.next'),tr=c.querySelector('.track');
  if(!prev||!next||!tr)return;
  if(tr.classList.contains('task-grid')){
    var key=tr.id==='horTrack'?'hor':'today';
    function turn(d){
      /* 必须走池子函数 —— 否则翻页会把「完成沉底」的顺序打回存储原序（用户抓到的 BUG）。 */
      var list=key==='today'?todayTodos():goalTodos();
      var pages=Math.max(1,Math.ceil(list.length/PAGE_SIZE));
      var p=(pageState[key]||0)+d;if(p<0)p=0;if(p>=pages)p=pages-1;
      pageState[key]=p;
      paintPage(tr,c,pageOf(list,key));
    }
    prev.addEventListener('click',function(){turn(-1);});
    next.addEventListener('click',function(){turn(1);});
    /* 初始禁用态由 paintPage 在渲染时设置，这里不发 scroll 事件（轨道不滚） */

    /* 滚轮翻页：轨道自己不滚（两行网格，一屏就是一页），所以滚轮得手动接管。
       两条纪律：①累积到阈值才翻，触控板那种连续小 delta 不会一抖一页；
       ②翻页后 340ms 静默，一次滑轮不会连翻三四页。
       已经翻到头上/尾上时不拦截默认行为 —— 让页面接着往下滚，别把人卡在卡片里。 */
    var accW=0, accT=0, lockW=0, WTH=40, WLOCK=340, WIDLE=400;
    function canTurn(d){
      var list=key==='today'?todayTodos():goalTodos();
      var pages=Math.max(1,Math.ceil(list.length/PAGE_SIZE));
      var q=(pageState[key]||0)+d;
      return q>=0&&q<pages;
    }
    c.addEventListener('wheel',function(e){
      /* 只认「纵向为主」的滚动。两指横滑（deltaX 占优，含 45° 斜滑）整条忽略，
         并且把已累积的量清零 —— 否则横滑末尾那点零头会把下一页顶出去。
         纵向滚动时 deltaX 通常只有几像素，0.85 这个比值不会误伤正常滚动。 */
      var ax=Math.abs(e.deltaX),ay=Math.abs(e.deltaY);
      if(ax>=ay*0.85){accW=0;return;}
      if(Date.now()<lockW){e.preventDefault();return;}   /* 刚翻过页：这段静默期连页面滚动一起吃掉 */
      /* 停手超过 400ms 就把半截累积作废：否则几次零散的小滚动（各 30px）会攒成
         一次翻页，用户只是想把页面往下滚一点，卡片却莫名跳了一页。 */
      var nowT=Date.now();
      if(nowT-accT>WIDLE)accW=0;
      accT=nowT;
      accW+=e.deltaY;
      if(Math.abs(accW)<WTH)return;
      var d=accW>0?1:-1;
      if(!canTurn(d)){accW=0;return;}                    /* 到头了：交给页面滚 */
      e.preventDefault();
      accW=0;
      var before=pageState[key]||0;
      turn(d);
      if((pageState[key]||0)!==before)lockW=Date.now()+WLOCK;
    },{passive:false});
    return;
  }
  function up(){prev.disabled=tr.scrollLeft<3;next.disabled=tr.scrollLeft>tr.scrollWidth-tr.clientWidth-3;}
  prev.addEventListener('click',function(){tr.scrollBy({left:-tr.clientWidth*.98,behavior:'smooth'});});
  next.addEventListener('click',function(){tr.scrollBy({left:tr.clientWidth*.98,behavior:'smooth'});});
  tr.addEventListener('scroll',up);up();
});

/* 日历：完整月视图（7 列 × 固定 6 行），上下滚动翻月，无左右按钮 */
var DOW=['日','一','二','三','四','五','六'];
var CAL_TODAY=TODAY();   /* 日历以真实今天为基准 */
var CAL_SPAN=3;                      /* 今天所在月份前后各 3 个月，共 7 块 */
var calBody=$('#cal'), calMH=0;

function calKey(d){return d.getFullYear()+'.'+String(d.getMonth()+1).padStart(2,'0')+'.'+String(d.getDate()).padStart(2,'0')+' 周'+DOW[d.getDay()];}
function calSame(a,b){return a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth()&&a.getDate()===b.getDate();}

function monthHTML(off){
  var first=new Date(CAL_TODAY.getFullYear(),CAL_TODAY.getMonth()+off,1);
  var y=first.getFullYear(),m=first.getMonth(),lead=first.getDay();
  var start=new Date(y,m,1-lead),h='<div class="cal-m"><div class="cal-dow">'+
    DOW.map(function(d){return '<span>'+d+'</span>';}).join('')+'</div><div class="cal-grid7">';
  /* 固定 42 格：本月前后用邻月的日期补位（灰色、不可点），这样每个月块等高，
     滚动吸附才对得上，日期看上去也是连续的 */
  for(var i=0;i<42;i++){
    var d=new Date(start.getFullYear(),start.getMonth(),start.getDate()+i);
    var out=d.getMonth()!==m,wd=d.getDay();
    /* 法定节假日 / 调休补班：数据来自 holidays.js（离线内置，缺年份就只按周末上色） */
    var hd=(typeof window.cnHoliday==='function')?window.cnHoliday(d):null;
    var rest=!!(hd&&hd.k==='rest'),swap=!!(hd&&hd.k==='work');
    /* 11-25 用户定：日历上的红点（有计划归档的标记）不要了 */
    var cls='cal-cell'+(out?' muted':'')+((wd===0||wd===6)?' we':'')+(calSame(d,CAL_TODAY)?' today':'')+
      (!out&&rest?' rest':'')+(!out&&swap?' swap':'');
    /* 另起一行的 muted 日期只是补位，不标记，免得灰格里还挂「休」字 */
    var tip=out||!hd?'':(rest?hd.n+' · 放假':hd.n+' · 调休上班');
    /* 「休 / 班」跟数字并排且基线对齐：格子只有 32.5px，贴角放会顶到右边界，
       并排放永远在格子中间，双位数也不挤 */
    var tag=(!out&&hd)?'<i class="'+(!rest?'s':'r')+'">'+(rest?'休':'班')+'</i>':'';
    /* 农历小字：邻月补位格不写（灰格再塞字就糊成一团），节日/节气/初一加深一档 */
    var ln=(!out&&typeof window.cnLunar==='function')?window.cnLunar(d):null;
    var cn=ln&&ln.t?'<span class="cl'+(ln.m?' mk':'')+'">'+ln.t+'</span>':'';
    h+='<div class="'+cls+'" data-d="'+calKey(d)+'"'+(out?'':' data-day="1"')+
      (tip?' title="'+tip+'"':'')+'><span class="cd">'+d.getDate()+tag+'</span>'+cn+'</div>';
  }
  return h+'</div></div>';
}

function renderCal(){
  var h='';
  for(var i=-CAL_SPAN;i<=CAL_SPAN;i++)h+=monthHTML(i);
  calBody.innerHTML=h;
  measureCal(true);
}

/* 容器高度 = 一个整月块的高度，保证任何时刻只完整露出一个月 */
function measureCal(init){
  var b=calBody.children[0];if(!b)return;
  var mh=b.getBoundingClientRect().height;if(!mh)return;
  if(Math.abs(mh-calMH)>0.5){calMH=mh;calBody.style.height=mh+'px';}
  if(init){
    var sb=calBody.style.scrollBehavior;calBody.style.scrollBehavior='auto';
    calBody.scrollTop=calMH*CAL_SPAN;
    calBody.style.scrollBehavior=sb||'';
  }
  syncCalLabel();
}

function syncCalLabel(){
  if(!calMH)return;
  var idx=Math.max(0,Math.min(CAL_SPAN*2,Math.round(calBody.scrollTop/calMH)));
  var d=new Date(CAL_TODAY.getFullYear(),CAL_TODAY.getMonth()+idx-CAL_SPAN,1);
  $('#calM').textContent=d.getFullYear()+' 年 '+(d.getMonth()+1)+' 月';
}

/* 日历只做展示：不绑点击、不跳页、不写日报（用户要求）。
   以前点日期会切到日报页并插入日期前缀，现在这条路已经去掉 —— 写日报走侧栏入口。 */
calBody.addEventListener('scroll',syncCalLabel,{passive:true});
renderCal();
if(window.ResizeObserver)new ResizeObserver(function(){measureCal(false);}).observe(calBody);

/* ── 本地天气 ──────────────────────────────────────────────
   11-25 用户定：天气卡片保留，但暂时不接真实天气数据，取数逻辑全部删除
   （weather.js / weather-get IPC / weatherGet 通道 / 定时刷新都没了）。
   卡片退回纯占位状态，等要接数据时再加回来。 */

/* 弹窗 */
var modalBg=$('#modalBg'),modalBox=$('#modalBox'),modalTitle=$('#modalTitle'),modalInput=$('#modalInput'),
    modalAmount=$('#modalAmount'),modalAmtRow=$('#modalAmtRow'),modalView=$('#modalView'),
    modalOk=$('#modalOk'),modalCancel=$('#modalCancel'),pending=null;
var curSign='out';
/* 11-25 用户定：详情弹窗点开就是可编辑状态，编辑按钮取消，改完自动存。
   关闭路径有三条（关闭按钮 / 点遮罩 / 取消键），统一走这个钩子在关窗前落一次盘，
   免得「刚敲完就点关闭」丢掉最后几个字。openModal 每次都清空，避免上一个弹窗的
   回调串到下一个弹窗里。 */
var modalBeforeClose=null;
modalAmtRow.querySelectorAll('button').forEach(function(b){b.addEventListener('click',function(){curSign=b.dataset.s;modalAmtRow.querySelectorAll('button').forEach(function(x){x.classList.toggle('on',x===b);});});});
/* 弹窗只有三种形态：
   ① 详情（view）—— 内容自己画在 #modalView 里，底部不摆按钮区，点空白 / Esc 关；
   ② 记一笔（amount）—— 名称 + 金额 + 收/支；
   ③ 单行输入（贴灵感）。 */
function openModal(title,opts){
  opts=opts||{};pending=opts.ctx||null;
  modalBeforeClose=null;
  var view=!!opts.view;
  modalBox.classList.remove('hist');   /* 每次打开先清掉上一个弹窗的专用类 */
  modalTitle.textContent=title;
  modalInput.value='';modalAmount.value='';
  modalView.style.display=view?'flex':'none';
  modalInput.style.display=view?'none':'block';
  modalAmtRow.style.display=(!view&&opts.amount)?'flex':'none';
  modalOk.style.display=view?'none':'inline-block';
  var modalActs=modalBox.querySelector('.acts');
  if(modalActs)modalActs.style.display=view?'none':'flex';
  modalBox.classList.toggle('wide',view);
  if(view){modalView.innerHTML=opts.viewHtml||'';}
  else{
    curSign='out';
    modalAmtRow.querySelectorAll('button').forEach(function(x){x.classList.toggle('on',x.dataset.s==='out');});
    modalInput.placeholder=opts.ph||'标题';
  }
  modalBg.classList.add('on');
  if(!view)(opts.amount?modalAmount:modalInput).focus();
}
/* 日报详情（11-25 用户定：点开就是可编辑状态，不再「只读 + 另开编辑」）
   正文直接是一个可输入的纸色框，外观沿用原来的 .jview-text，回车换行原样保留。
   存盘时机三个：输入停 500ms、失焦、关窗（modalBeforeClose）—— 都不会丢最后几个字。
   存完只改列表里对应那一条的正文文字，不 renderJournals：整列重画会把滚动位置弹回顶部。 */
function showJournalDetail(it){
  var p=(it.date||'').split(' ');
  var idx=S.journals.indexOf(it);
  var html='<div class="jview-date">'+esc(p[0]||it.date)+' <span>'+(p[1]||'')+'</span></div>'+
    '<textarea class="jview-text jview-edit" data-jtext spellcheck="false" aria-label="日报正文，可直接编辑"></textarea>'+
    '<div class="jview-acts">'+
      ''+delBtnHTML('','data-jdel','删除这条日报')+''+
    '</div>';
  openModal('日报详情',{view:true,viewHtml:html});
  var ta=modalView.querySelector('[data-jtext]');
  ta.value=it.text||'';
  var saved=it.text||'',timer=null;
  function commit(){
    if(timer){clearTimeout(timer);timer=null;}
    var v=ta.value.replace(/\r/g,'');
    if(v===saved)return false;
    /* 清空等于删内容，但真删有专门的删除按钮 —— 这里退回上一次的正文，别把日报写成空白 */
    if(!v.trim()){ta.value=saved;toast('正文不能为空，已保留原文 ✍️');return false;}
    saved=v;it.text=v;
    var body=$('#journalList').querySelector('.jrow[data-ts="'+it.ts+'"] .jbody');
    if(body)body.innerHTML=journalBodyHTML(v);
    save();return true;
  }
  ta.addEventListener('input',function(){if(timer)clearTimeout(timer);timer=setTimeout(commit,500);});
  ta.addEventListener('blur',commit);
  modalBeforeClose=commit;
  var del=modalView.querySelector('[data-jdel]');
  if(del)del.addEventListener('click',function(){
    confirmDelete('确定删除这条日报吗？',function(){
      if(idx>-1){S.journals.splice(idx,1);save();renderJournals();}
      closeModal();toast('已删除这条日报 🗑️');
    });
  });
}
/* 待办详情（11-25 用户定：点开就是可编辑状态，编辑按钮取消）
   标题是一行大字的输入框、备注是多行框、等级是三个小胶囊 —— 点哪改哪，改完自动存。
   存完只改列表那一行的文字/标签（refreshTodoRow），不 renderTodos：整列重建会把滚动位置弹回顶部。
   弹窗用 .hist 变体（高度自适应），别撑成 500px 的空壳。 */
function refreshTodoRow(it){
  var row=document.querySelector('.tcard[data-cid="'+todoId(it)+'"]');
  if(!row)return;
  var k=KLAB[it.k]||KLAB.daily;
  var tg=row.querySelector('.acc-tag');if(tg){tg.textContent=k[0];tg.className='acc-tag '+k[1];}
  var tt=row.querySelector('.acc-ttl');if(tt)tt.textContent=it.t||'';
  var ds=row.querySelector('.acc-desc');if(ds)ds.textContent=it.note||'还没写备注';
}
function showTodoDetail(it){
  var meta=[it.hor==='today'?'今日待办':'长期目标',it.d||'',it.done?'已完成':'']
    .filter(function(x){return !!x;}).join(' · ');
  var cats=[['imp','重要'],['daily','日常'],['heavy','重点']].map(function(p){
    return '<button class="tview-cat'+(it.k===p[0]?' on':'')+'" type="button" data-k="'+p[0]+'">'+p[1]+'</button>';
  }).join('');
  var html='<div class="tview-head">'+
      '<input class="tview-ttl tview-ttl-edit" data-ttl type="text" spellcheck="false" aria-label="任务主题，可直接编辑" placeholder="任务主题" value="'+esc(it.t||'')+'">'+
      '<span class="tview-meta">'+esc(meta)+'</span>'+
    '</div>'+
    '<div class="tview-cats">'+cats+'</div>'+
    '<textarea class="jview-text tview-note" data-tnote spellcheck="false" aria-label="任务备注，可直接编辑" placeholder="这条还没写备注，点这里补一笔"></textarea>'+
    '<div class="jview-acts">'+
      ''+delBtnHTML('','data-tdel','删除这条任务')+''+
    '</div>';
  openModal('任务详情',{view:true,viewHtml:html});
  modalBox.classList.add('hist');
  var ttl=modalView.querySelector('[data-ttl]'),note=modalView.querySelector('[data-tnote]');
  note.value=it.note||'';
  var savedT=it.t||'',savedN=it.note||'',savedK=it.k||'daily',timer=null,dirty=false;
  /* 备注框跟着内容长高（最多到视口 1/3 高），长备注不用在 2 行的小窗里内滚 */
  function grow(){
    note.style.height='auto';
    note.style.height=Math.min(note.scrollHeight+2,Math.round(innerHeight*.34))+'px';
  }
  function commit(){
    if(timer){clearTimeout(timer);timer=null;}
    var t=ttl.value.trim(),n=note.value.replace(/\r/g,'').trim();
    if(!t){ttl.value=savedT;t=savedT;}      /* 标题不能空，空就退回上一次的 */
    if(t===savedT&&n===savedN&&savedK===(it.k||'daily'))return false;
    savedT=t;savedN=n;it.t=t;it.note=n;it.k=savedK;
    refreshTodoRow(it);save();dirty=true;return true;
  }
  ttl.addEventListener('input',function(){if(timer)clearTimeout(timer);timer=setTimeout(commit,500);});
  note.addEventListener('input',function(){grow();if(timer)clearTimeout(timer);timer=setTimeout(commit,500);});
  ttl.addEventListener('blur',commit);
  note.addEventListener('blur',commit);
  grow();
  modalView.querySelectorAll('.tview-cat').forEach(function(b){
    b.addEventListener('click',function(){
      savedK=b.dataset.k;
      modalView.querySelectorAll('.tview-cat').forEach(function(x){x.classList.toggle('on',x===b);});
      commit();
    });
  });
  modalBeforeClose=commit;
  var del=modalView.querySelector('[data-tdel]');
  if(del)del.addEventListener('click',function(){
    confirmDelete('确定删除这条吗？',function(){
      if(it.hor!=='today')logGoal(it.t,it.hor,'removed');
      S.todos=S.todos.filter(function(x){return x!==it;});
      save();renderTodos();paintHolidayCard();closeModal();toast('已删除这条任务 🗑️');
    });
  });
}
function closeModal(){
  var f=modalBeforeClose;modalBeforeClose=null;
  /* 详情弹窗点开即可编辑：关窗（点空白 / Esc）统一在这里落盘，
     真有改动才提示一声，没改就安静关掉 —— 少一次多余的点「关闭」。 */
  var changed=false;
  if(f){try{changed=!!f();}catch(e){}}
  modalBg.classList.remove('on');
  if(changed)toast('已保存 ✎');
}
document.querySelectorAll('[data-add]').forEach(function(b){b.addEventListener('click',function(){
  var t=b.dataset.add;
  if(t==='idea')openModal('贴一张灵感',{ph:'一句话灵感…',ctx:{type:'idea'}});
  else if(t==='ledger')openModal('记一笔',{amount:true,ph:'这笔是啥，如：午餐',ctx:{type:'ledger'}});
});});
$('#modalCancel').addEventListener('click',closeModal);
modalBg.addEventListener('click',function(e){if(e.target===modalBg)closeModal();});
$('#modalOk').addEventListener('click',function(){
  /* 只读弹窗（view）里 pending 是 null，这里防御一下，免得回车/脚本触发时抛错 */
  if(!pending)return;
  var v=modalInput.value.trim();
  if(pending.type==='idea'){
    if(!v){toast('先写点东西嘛');return;}
    S.ideas.push({t:v});
    save();closeModal();renderIdeas();toast('已贴上墙 🎧');
  } else if(pending.type==='ledger'){
    var amt=parseFloat(modalAmount.value);
    if(!v&&!amt){toast('写个名儿或金额呗');return;}
    if(isNaN(amt)||amt<=0){toast('金额填个正数嘛');return;}
    S.ledger.push({d:v||'一笔',a:curSign==='in'?Math.abs(amt):-Math.abs(amt),ts:Date.now()});
    save();closeModal();renderLedger();toast(curSign==='in'?('入账 +¥'+amt+' 💰'):('已支出 -¥'+amt+' 💸'));
  }
});

/* toast */
/* toast 只放纯文字：以前用 innerHTML，名字里带 < 的内容能直接注入 DOM。 */
var toastTimer;function toast(msg){var t=$('#toast');t.textContent=msg;t.classList.add('on');clearTimeout(toastTimer);toastTimer=setTimeout(function(){t.classList.remove('on');},1800);}

/* 二次确认（所有删除统一走这里防误触）
   11-25 用户定：交互换成一对扳闸（YES / NO）。拍下开关后先让动画走完再执行 ——
   YES 要等另一根被甩开（300ms）才关窗，NO 正过来就关。重复打开时两杆先复位。 */
var confirmBg=$('#confirmBg'),confirmMsg=$('#confirmMsg'),
    cfYes=$('#cfYes'),cfNo=$('#cfNo'),confirmCb=null,confirmTimer=null;
function confirmDelete(msg,onYes){
  confirmMsg.textContent=msg;confirmCb=onYes||null;
  if(confirmTimer){clearTimeout(confirmTimer);confirmTimer=null;}
  cfYes.checked=false;cfNo.checked=false;
  confirmBg.classList.add('on');
  setTimeout(function(){try{cfYes.focus({preventScroll:true});}catch(e){};},90);
}
function closeConfirm(){
  confirmBg.classList.remove('on');confirmCb=null;
  if(confirmTimer){clearTimeout(confirmTimer);confirmTimer=null;}
}
cfYes.addEventListener('change',function(){
  if(!cfYes.checked)return;
  if(confirmTimer)clearTimeout(confirmTimer);
  confirmTimer=setTimeout(function(){
    var cb=confirmCb;closeConfirm();if(cb)cb();
  },360);
});
cfNo.addEventListener('change',function(){
  if(!cfNo.checked)return;
  if(confirmTimer)clearTimeout(confirmTimer);
  confirmTimer=setTimeout(closeConfirm,300);
});
confirmBg.addEventListener('click',function(e){if(e.target===confirmBg)closeConfirm();});
document.addEventListener('keydown',function(e){
  if(e.key==='Escape'&&confirmBg.classList.contains('on')){e.preventDefault();closeConfirm();}
});

/* 粒子动效背景 */
(function(){
  if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  var cv=$('#bg'),ctx=cv.getContext('2d'),ps=[],W,H;
  function rs(){W=cv.width=innerWidth;H=cv.height=innerHeight;}
  /* 11-25 晚：最大化/还原是逐帧改窗口尺寸，期间 innerWidth 每帧都变。
     这几十帧里如果每帧都重设 canvas 宽高（等于重新分配整屏缓冲）会直接吃掉动画的帧率，
     所以动画期间不重设、不绘制；动画结束后 loop 里发现尺寸不符再补一次。 */
  function winAnimating(){return document.body.classList.contains('win-animating');}
  rs();addEventListener('resize',function(){if(!winAnimating())rs();});
  var cols=['rgba(232,85,45,','rgba(185,139,224,'];
  for(var i=0;i<46;i++)ps.push({x:Math.random()*W,y:Math.random()*H,r:Math.random()*2.2+0.6,
    vx:(Math.random()-.5)*.25,vy:(Math.random()-.5)*.25,c:cols[i%2],a:Math.random()*.4+.15});
  /* 弹窗打开 / 窗口收进托盘时停笔不画：这几颗点没人看，但 backgroundThrottling
     关掉之后它会一直按 60fps 重绘整屏 canvas。停的是「绘制」，rAF 照样排下一次，
     所以恢复是自动的（弹窗一关、窗口一露出来就接着动）。 */
  (function loop(){
    var anim=winAnimating();
    if(!anim&&(W!==innerWidth||H!==innerHeight))rs();
    if(!anim&&!document.hidden&&!document.body.classList.contains('modal-open')){
      ctx.clearRect(0,0,W,H);
      for(var i=0;i<ps.length;i++){var p=ps[i];p.x+=p.vx;p.y+=p.vy;
        if(p.x<0||p.x>W)p.vx*=-1;if(p.y<0||p.y>H)p.vy*=-1;
        ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,7);ctx.fillStyle=p.c+p.a+')';ctx.fill();}
    }
    requestAnimationFrame(loop);
  })();
})();

/* 搜索（粗野主义输入框）：跨 待办/灵感/习惯/阅读/账本 */
var searchInput=$('#searchInput'),searchPanel=$('#searchPanel');
/* 方向一：搜索结果只标两个池子；老 hor 值(short/mid/long)统一显示「长期目标」。 */
function poolTag(hor){return hor==='today'?'今日待办':'长期目标';}
function doSearch(q){
  q=(q||'').trim();
  if(!q){searchPanel.classList.remove('on');return;}
  var ql=q.toLowerCase(),res=[];
  S.todos.forEach(function(it){if(((it.t||'')+' '+(it.note||'')).toLowerCase().indexOf(ql)>=0)res.push({v:'todos',tag:poolTag(it.hor),t:it.t,hor:it.hor});});
  (S.journals||[]).forEach(function(it){
    if(((it.text||'')+' '+(it.date||'')).toLowerCase().indexOf(ql)>=0)
      res.push({v:'journal',tag:'日报',t:(it.date||'')+' · '+(it.text||'').replace(/\s+/g,' ').slice(0,60)});
  });
  S.ideas.forEach(function(it){if((it.t||'').toLowerCase().indexOf(ql)>=0)res.push({v:'ideas',tag:'灵感',t:it.t});});
  S.ledger.forEach(function(e){if((e.d||'').toLowerCase().indexOf(ql)>=0)res.push({v:'ledger',tag:'账本',t:e.d+' '+(e.a>0?'+':'')+e.a+' 元'});});
  /* 计划历史（今日任务）：仍从 planDays.items 快照找 */
  Object.keys(S.planDays||{}).forEach(function(k){
    var d=S.planDays[k];
    (d.items||[]).forEach(function(it){
      if(((it.t||'')+' '+(it.note||'')+' '+k).toLowerCase().indexOf(ql)>=0)
        res.push({v:'planhist',tag:'历史计划',t:k+' · '+it.t+(it.done?' ✓':''),day:k});
    });
  });
  /* 阶段性任务历史（11-19）：从 goalLog 事件找，日期用事件发生日 */
  (S.goalLog||[]).forEach(function(g){
    var day=goalEventDay(g.ts);
    if(((g.t||'')+' '+day).toLowerCase().indexOf(ql)>=0)
      res.push({v:'goalhist',tag:'目标记录',t:day+' · '+(GOAL_ACT[g.action]||'记录')+' '+g.t,day:day});
  });
  searchPanel.innerHTML=res.length?res.slice(0,12).map(function(r){
    return '<button class="s-item" data-v="'+r.v+'" data-hor="'+(r.hor||'')+'" data-day="'+(r.day||'')+'"><span class="s-tag">'+r.tag+'</span><span class="s-txt">'+esc(String(r.t))+'</span></button>';
  }).join(''):'<div class="s-empty">没找到「'+esc(q)+'」，再练练？</div>';
  searchPanel.classList.add('on');
}
searchInput.addEventListener('input',function(){doSearch(searchInput.value);});
searchInput.addEventListener('focus',function(){doSearch(searchInput.value);});
searchInput.addEventListener('keydown',function(e){
  if(e.key==='Enter'){var f=searchPanel.querySelector('.s-item');if(f)f.click();}
  else if(e.key==='Escape'){searchPanel.classList.remove('on');searchInput.blur();}
});
searchPanel.addEventListener('click',function(e){
  var b=e.target.closest('.s-item');if(!b)return;
  var v=b.dataset.v,hor=b.dataset.hor;
  /* 11-25 历史页签删除：搜索命中的历史条目改为跳到对应池子（今日/长期），不再 opening 空历史面板 */
  if(v==='planhist'){switchView('todos');setTaskTab('today');}
  else if(v==='goalhist'){switchView('todos');setTaskTab('hor');}
  else{
    switchView(v);
    if(v==='todos'){
      /* 按池子定位：old short/mid/long 与新 goal 都进长期目标池。 */
      if(hor&&hor!=='today'){setTaskTab('hor');pageState.hor=0;renderHorTodos();}
      else{setTaskTab('today');pageState.today=0;renderTodos();}
    }
  }
  searchPanel.classList.remove('on');
});
document.addEventListener('click',function(e){
  if(!e.target.closest('.input-container'))searchPanel.classList.remove('on');
});

/* 本子设置 · 左栏 Phantom 按钮 */
var settingsBg=$('#settingsBg'),setMotionBtn=$('#setMotion');
$('#phantomSet').addEventListener('click',function(){settingsBg.classList.add('on');});
settingsBg.addEventListener('click',function(e){if(e.target===this)settingsBg.classList.remove('on');});
/* 页面动效开关：落盘到 S.settings.motion */
var motionOn=S.settings.motion!==false;
function applyMotion(){
  document.body.classList.toggle('no-motion',!motionOn);
  setMotionBtn.textContent=motionOn?'开':'关';
  setMotionBtn.classList.toggle('on',motionOn);
  setMotionBtn.classList.toggle('ghost',!motionOn);
}
setMotionBtn.addEventListener('click',function(){
  motionOn=!motionOn;S.settings.motion=motionOn;
  applyMotion();save();toast(motionOn?'动效已开启 ✨':'动效已关闭');
});

/* 设置：开机自启 / 关窗后台 —— 状态以 S.settings 为准，主进程负责真正生效 */
function syncSettingsUI(){
  var sv=$('#setVer');if(sv)sv.textContent=(api&&api.appVersion)?api.appVersion:'3.0.0';
  var a=$('#setAutoStart'),k=$('#setKeepRun');
  if(a){a.textContent=S.settings.autoStart?'开':'关';a.classList.toggle('on',S.settings.autoStart);a.classList.toggle('ghost',!S.settings.autoStart);}
  if(k){k.textContent=S.settings.keepRunning?'开':'关';k.classList.toggle('on',S.settings.keepRunning);k.classList.toggle('ghost',!S.settings.keepRunning);}
  applyMotion();
  paintStandup();
}
var autoBtn=$('#setAutoStart');
if(autoBtn)autoBtn.addEventListener('click',function(){
  var on=!S.settings.autoStart;S.settings.autoStart=on;save();syncSettingsUI();
  if(api&&api.setAutoStart)api.setAutoStart(on);
  toast(on?'下次开机自动在后台等着你':'已关掉开机自启');
});
var keepBtn=$('#setKeepRun');
if(keepBtn)keepBtn.addEventListener('click',function(){
  var on=!S.settings.keepRunning;S.settings.keepRunning=on;save();syncSettingsUI();
  toast(on?'点叉只是收进托盘，不会退出':'点叉就真的退出');
});

/* ═══ 久坐提醒（起身活动）════════════════════════════════
   计时在主进程（点叉收托盘也照跑），这里只管三件事：
   ① 设置页两行（开关 / 间隔）② 到点的提醒卡 ③ 卡片里的休息音乐。
   倒计时每秒自己走一格，主进程推状态时再对齐 —— 否则那行数字会一直停在打开时的值。 */
var suBg=$('#standupBg'),suAudio=$('#suAudio'),suPlayBtn=$('#suPlay'),suRail=$('#suRail');
var suShownIdx=-1;   /* 上一次画出来的曲目序号：换歌才触发曲名动效 */
var suSwitch=$('#suSwitch'),suInt=$('#suInt');
var suLive={enabled:false,intervalMin:45,remainMs:0,pending:false};

function suCfg(){
  if(!S.settings.standup||typeof S.settings.standup!=='object')S.settings.standup={enabled:false,intervalMin:45};
  return S.settings.standup;
}
function suFmtTime(sec){
  sec=Math.max(0,Math.floor(sec||0));
  var m=Math.floor(sec/60),s=sec%60;
  return m+':'+(s<10?'0':'')+s;
}
function paintStandup(st){
  if(st)suLive=st;
  var c=suCfg(),on=c.enabled===true;
  if(!suRail)return;
  var eta=$('#suRailEta'),tag=$('#suRailTag'),note=$('#suRailNote'),fg=$('#suRailFg');
  if(suSwitch){
    suSwitch.checked=on;
    suSwitch.classList.toggle('on',on);
    suSwitch.setAttribute('aria-checked',on?'true':'false');
  }
  /* 胶囊固定显示「设置时间」——它是个设置入口，不再显示当前分钟数（11-23 用户定）。
     当前值只在打开的设置弹窗里看，避免每次重绘都把文案冲回数字。 */
  if(suInt)suInt.textContent='设置时间';
  suRail.classList.toggle('off',!on);
  suRail.classList.toggle('pending',!!(on&&suLive.pending));
  if(!on){
    /* 关闭态不再摆一个「—」+ 小字（读起来像数据没加载出来）：
       大字位改成一句手写话，小字位留空，进度条改成斜纹空槽 —— 三处一起说「歇着」。 */
    if(eta)eta.textContent='还没开练';
    if(tag)tag.textContent='';
    if(note)note.textContent='开了就到点喊你打球';
    if(fg)fg.style.width='0%';
  }else if(suLive.pending){
    if(eta)eta.textContent='快起来';
    if(tag)tag.textContent='就差你';
    if(note)note.textContent='起来打球去';
    if(fg)fg.style.width='100%';
  }else{
    var total=c.intervalMin*60000,left=Math.max(0,suLive.remainMs||0);
    var mm=Math.floor(left/60000),ss=Math.floor((left%60000)/1000);
    if(eta)eta.textContent=(mm<10?'0':'')+mm+':'+(ss<10?'0':'')+ss;
    if(tag)tag.textContent='练习中';
    if(note)note.textContent='到点喊你打篮球';
    if(fg)fg.style.width=(total>0?(1-left/total)*100:0).toFixed(1)+'%';
  }
}
/* 每秒把剩余时间往下推一格，顺手把右栏也刷了（两处显示的是同一个事实）。
   **不能写成「每跑一次 tick 就减 1000」**：窗口收进托盘、或切到别的应用之后，
   Chromium 会把渲染层的定时器节流到每分钟才跑一次，那样 60 秒才减 1 秒，
   倒计时看着就像停住了 —— 这就是「后台不计时」的真正原因。
   改成按真实时间差递减：被延迟多久，就一次减掉多久，数字始终对得上。
   主进程那边一直是准的（单调时钟 + 1 秒 tick），这里只是把显示追回来。 */
var suTickAt=0;
setInterval(function(){
  var now=Date.now();
  /* 判断「要不要倒计时」看本地开关，不看主进程推来的 suLive.enabled：
     刚打开开关时 save 还在 120ms 节流里，主进程要等落盘才重排，这一秒内
     suLive 还是旧的 false —— 用它会白停一格，看着像「开关没生效」。 */
  if(!suCfg().enabled){suTickAt=0;return;}
  if(!suTickAt)suTickAt=now;
  var dt=now-suTickAt;
  suTickAt=now;
  if(!suLive.pending)suLive.remainMs=Math.max(0,suLive.remainMs-dt);
  suLive.enabled=true;
  paintStandup();
},1000);
/* 回到前台再跟主进程对一次表：系统睡眠、进程被挂起这类情况会让本地推算落后，
   这里以主进程的单调时钟为准，一次性纠回来。 */
document.addEventListener('visibilitychange',function(){
  if(document.visibilityState==='visible'&&api&&api.standupGet){
    suTickAt=0;
    api.standupGet().then(paintStandup);
  }
});

if(suSwitch)suSwitch.addEventListener('click',function(){
  var c=suCfg();c.enabled=!c.enabled;
  /* 先把显示状态按本地配置摆好，不等主进程那一轮广播：
     落盘有 120ms 节流，主进程要收到 save 才重排，中间这段时间屏幕上会停在
     00:00（或沿用上一轮的残余数字），看起来就像开关没反应。 */
  suLive.enabled=c.enabled;
  suLive.pending=false;
  suLive.remainMs=c.enabled?c.intervalMin*60000:0;
  suTickAt=Date.now();
  if(!c.enabled)closeStandup();
  save();paintStandup();
  if(api&&api.standupGet)api.standupGet().then(paintStandup);
  toast(c.enabled?'久坐提醒已开 · 每 '+c.intervalMin+' 分钟喊你打球':'久坐提醒已关 · 先歇着');
});
/* 间隔完全手动：点右栏胶囊打开输入框，填多少就是多少。
   11-23 用户定：不再设上下限（原来的 5~240 全去掉），也没有固定档位按钮。
   唯一的地板是「必须 ≥1 的有限整数」——间隔为 0 或负数会让主进程每秒反复到点弹窗，
   那是程序失控不是「不设限」，所以这一层保护保留；主进程 suCfg / 数据层 baseNormalize
   都留了同样的地板，三处口径一致。 */
var siBg=$('#suIntBg'),siNum=$('#siNum'),
    siMinus=$('#siMinus'),siPlus=$('#siPlus');
var SU_STEP=5;
function siClamp(v){
  v=Math.round(Number(v));
  if(!isFinite(v))return suCfg().intervalMin;
  return Math.max(1,v);              // 只挡非法值与 ≤0，不再有 240 上限
}
/* force=true：由步进按钮触发的写入，必须落进输入框。
   不给 force 时如果输入框正在被编辑就不覆盖 —— 否则用户敲到一半会被冲掉。 */
function siPaint(v,force){
  var n=siClamp(v);
  if(siNum&&(force||document.activeElement!==siNum))siNum.value=n;
}
function siRead(){
  /* 输入框可能是空的或写着 “-” 这类中间态，取不到数就退回当前配置 */
  var v=parseInt(siNum&&siNum.value,10);
  return isFinite(v)?siClamp(v):suCfg().intervalMin;
}
function openSuInt(){
  if(!siBg)return;
  siPaint(suCfg().intervalMin);
  siBg.classList.add('on');
  if(siNum)setTimeout(function(){siNum.focus();siNum.select();},60);
}
function closeSuInt(){if(siBg)siBg.classList.remove('on');}
function applySuInt(){
  var v=siRead(),c=suCfg();
  closeSuInt();
  if(v===c.intervalMin){toast('还是每 '+v+' 分钟');return;}
  c.intervalMin=v;
  /* 改间隔 = 重开一轮（主进程 suReset 也是这个语义），这里同步把倒计时清零到新间隔 */
  suLive.remainMs=v*60000;suTickAt=Date.now();suLive.pending=false;
  save();paintStandup();
  if(api&&api.standupGet)api.standupGet().then(paintStandup);
  toast('改成每 '+v+' 分钟提醒一次');
}
if(suInt)suInt.addEventListener('click',openSuInt);
if(siMinus)siMinus.addEventListener('click',function(){siPaint(siRead()-SU_STEP,true);});
if(siPlus)siPlus.addEventListener('click',function(){siPaint(siRead()+SU_STEP,true);});
if(siNum){
  /* 打字过程中完全不干预，离开输入框时才归位到合法整数。 */
  siNum.addEventListener('blur',function(){siPaint(siRead(),true);});
  siNum.addEventListener('keydown',function(e){
    if(e.key==='Enter'){e.preventDefault();applySuInt();}
    else if(e.key==='ArrowUp'){e.preventDefault();siPaint(siRead()+SU_STEP,true);}
    else if(e.key==='ArrowDown'){e.preventDefault();siPaint(siRead()-SU_STEP,true);}
  });
}
if($('#siSave'))$('#siSave').addEventListener('click',applySuInt);
if($('#siCancel'))$('#siCancel').addEventListener('click',closeSuInt);
if(siBg)siBg.addEventListener('click',function(e){if(e.target===siBg)closeSuInt();});
document.addEventListener('keydown',function(e){
  if(e.key==='Escape'&&siBg&&siBg.classList.contains('on')){e.preventDefault();closeSuInt();}
});

/* 提醒卡 + 休息音乐
   播放列表由主进程扫 audio/ 目录得到：丢 mp3 进去就出现，不用改任何配置。
   曲名按「艺术家 - 曲名」拆；单曲不显示切歌箭头；播完自动下一首，最后一首回到第一首。 */
var suTracks=[],suIdx=0,suErrCount=0;
function suPlayMusic(){
  if(!suAudio||!suAudio.getAttribute('src'))return;
  var p=suAudio.play();
  if(p&&p.catch)p.catch(function(){});  /* 自动播放被拦就静默，用户可以手动点 */
}
function suStopMusic(){
  if(!suAudio)return;
  try{suAudio.pause();suAudio.currentTime=0;}catch(e){}
}
function suPaintTrack(){
  var pl=$('#suPlayer');
  if(!suTracks.length){if(pl)pl.style.display='none';return;}
  if(pl)pl.style.display='';
  var t=suTracks[suIdx]||{};
  /* 曲名和艺术家拆成两行（唱片机卡片里是一条主标题 + 一条小字），
     所以这里分别写 textContent，不再拼 <i> —— 也就不需要 esc()。 */
  var b=$('#suTrack'),ar=$('#suArtist');
  if(b){
    b.textContent=t.title||'';
    /* 换歌才滑一下：窗口 focus 也会重画这一行，每次都滑就成了抽搐。
       用 rAF 重启动画，不写 void offsetWidth 强制重排。 */
    if(suShownIdx!==-1&&suShownIdx!==suIdx){
      b.classList.remove('swap');
      requestAnimationFrame(function(){b.classList.add('swap');});
    }
  }
  if(ar)ar.textContent=t.artist||'本地音乐';
  suShownIdx=suIdx;
  var c=$('#suCount');if(c)c.textContent=(suIdx+1)+'/'+suTracks.length;
  var multi=suTracks.length>1;
  ['#suPrev','#suNext'].forEach(function(sel){var n=$(sel);if(n)n.style.display=multi?'grid':'none';});
}
function suLoadTrack(i,play){
  if(!suTracks.length||!suAudio)return;
  suIdx=((i%suTracks.length)+suTracks.length)%suTracks.length;
  suAudio.src=suTracks[suIdx].file;
  suPaintTrack();
  if(play)suPlayMusic();
}
/* 每次弹卡都重新扫一遍 audio/ —— 用户中途丢进去的歌，下一次提醒就能听到，
   不用重启应用。当前这首如果还在列表里就接着它，不打断。 */
function suSameList(a,b){
  if(a.length!==b.length)return false;
  for(var i=0;i<a.length;i++){if(a[i].file!==b[i].file)return false;}
  return true;
}
function suRefreshList(done){
  if(!api||!api.audioList){if(done)done();return;}
  api.audioList().then(function(r){
    var next=(r&&r.tracks)||[];
    /* 列表没变就别动 —— 重设 src 会把正在播的歌打断（窗口一获得焦点就刷，
       不判等的话切回来听歌会被掐一下）。 */
    if(suSameList(next,suTracks)){suPaintTrack();if(done)done();return;}
    if(!next.length){suTracks=[];suIdx=0;suPaintTrack();if(done)done();return;}
    var cur=suTracks[suIdx]?suTracks[suIdx].file:'';
    var wasPlaying=suAudio&&!suAudio.paused;
    suTracks=next;
    var i=-1;
    for(var k=0;k<suTracks.length;k++){if(suTracks[k].file===cur){i=k;break;}}
    suIdx=i>=0?i:0;
    suLoadTrack(suIdx,false);
    if(wasPlaying)suPlayMusic();
    if(done)done();
  }).catch(function(){if(done)done();});
}
function openStandup(payload){
  if(!suBg)return;
  /* 起身提醒优先级最高：先把设置/更新这些还开着的弹窗收掉，
     否则会叠成两层弹窗（用户从设置里改完间隔，很可能立刻就撞上提醒） */
  document.querySelectorAll('.modal-bg.on').forEach(function(n){if(n!==suBg)n.classList.remove('on');});
  if(payload){
    if(payload.title&&$('#suTitle'))$('#suTitle').textContent=payload.title;
    if(payload.message&&$('#suMsg'))$('#suMsg').textContent=payload.message;
  }
  suBg.classList.add('on');
  suRefreshList(function(){suPlayMusic();});
}
function closeStandup(){
  if(suBg)suBg.classList.remove('on');
  suStopMusic();
}
function respondStandup(kind){
  closeStandup();
  if(api&&api.standupRespond)api.standupRespond(kind).then(paintStandup);
  toast(kind==='done'?'起来动动 · 下一轮 '+suCfg().intervalMin+' 分钟后再喊':'行，再坐一会儿');
}
/* 进度只写一个变量：.su-fill 的宽度和走针的 left 都在 CSS 里由 --r 算出来，
   这样两处永远同步，也不用每帧摸两个元素的 style。 */
function suSetProgress(r){
  var p=$('#suProg');if(!p)return;
  r=Math.max(0,Math.min(1,r||0));
  p.style.setProperty('--r',r.toFixed(4));
}
function suSetPlaying(on){
  if(suPlayBtn)suPlayBtn.classList.toggle('playing',on);
  var pl=$('#suPlayer');if(pl)pl.classList.toggle('playing',on);
}
if($('#suDone'))$('#suDone').addEventListener('click',function(){respondStandup('done');});
if($('#suLater'))$('#suLater').addEventListener('click',function(){respondStandup('later');});
if(suBg){
  /* 提醒卡不做「点遮罩关闭」：起身提醒必须选一个，不能糊里糊涂点空白划过去 */
  if(suAudio){
    suAudio.addEventListener('loadedmetadata',function(){
      suErrCount=0;
      suSetProgress(0);
      if($('#suTime'))$('#suTime').textContent='0:00';
      if($('#suDur'))$('#suDur').textContent=suFmtTime(suAudio.duration);
    });
    suAudio.addEventListener('timeupdate',function(){
      var d=suAudio.duration||0;if(!d)return;
      suSetProgress(suAudio.currentTime/d);
      if($('#suTime'))$('#suTime').textContent=suFmtTime(suAudio.currentTime);
      if($('#suDur'))$('#suDur').textContent=suFmtTime(d);
    });
    /* 播完自动下一首；只有一首时等于单曲循环，整首放完再从头来 */
    suAudio.addEventListener('ended',function(){suLoadTrack(suIdx+1,true);});
    /* 某首解不了码（比如酷狗加密的 .kgg 改了扩展名）就跳过去；
       全部都不行才把整条播放器收起来 */
    suAudio.addEventListener('error',function(){
      suErrCount++;
      if(suErrCount<=suTracks.length&&suTracks.length>1){suLoadTrack(suIdx+1,false);}
      else{var pl=$('#suPlayer');if(pl)pl.style.display='none';}
    });
    /* 播放态两处一起切：按钮换图标 + 唱片开始转（只动 transform，不碰布局） */
    suAudio.addEventListener('play',function(){suSetPlaying(true);});
    suAudio.addEventListener('pause',function(){suSetPlaying(false);});
    if(suPlayBtn)suPlayBtn.addEventListener('click',function(){
      if(suAudio.paused)suPlayMusic();else suAudio.pause();
    });
    ['#suPrev','#suNext'].forEach(function(sel){
      var n=$(sel);if(!n)return;
      n.addEventListener('click',function(e){
        e.stopPropagation();
        suLoadTrack(suIdx+(sel==='#suPrev'?-1:1),true);
      });
    });
    var suProgEl=$('#suProg');
    if(suProgEl)suProgEl.addEventListener('click',function(e){
      var d=suAudio.duration||0;if(!d)return;
      var r=suProgEl.getBoundingClientRect();
      suAudio.currentTime=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*d;
    });
  }
}
/* 播放条右侧两个管理按钮 */
if($('#suAdd'))$('#suAdd').addEventListener('click',function(){
  var btn=this;
  if(!api||!api.musicAdd){toast('这个版本还不支持在应用内加歌');return;}
  btn.disabled=true;
  api.musicAdd().then(function(r){
    btn.disabled=false;
    if(!r||!r.ok){toast('添加失败，可以直接把文件拖进 music 文件夹');return;}
    if(r.canceled)return;
    if(!r.added){toast(r.skipped?'这些不是能播的音频文件':'没选到文件');return;}
    var had=suTracks.length;
    var playing=!suAudio.paused;
    var keep=suTracks[suIdx]?suTracks[suIdx].file:'';
    suTracks=r.tracks||[];
    /* 加完自动切到刚加的这首（用户刚选的，多半就是现在想听的那首） */
    var target=-1,newName=(r.names&&r.names[0])||'';
    for(var k=0;k<suTracks.length;k++){if(suTracks[k].name===newName){target=k;break;}}
    if(target<0)for(var m=0;m<suTracks.length;m++){if(suTracks[m].file===keep){target=m;break;}}
    suIdx=target<0?0:target;
    if(!had){
      suLoadTrack(suIdx,true);          /* 之前一首都没有，加完直接播 */
    }else{
      suAudio.src=suTracks[suIdx].file;
      suPaintTrack();
      if(playing)suPlayMusic();
    }
    toast('已加入 '+r.added+' 首音乐'+(r.skipped?'，跳过 '+r.skipped+' 个非音频':''));
  }).catch(function(){btn.disabled=false;toast('添加失败，可以直接拖进 music 文件夹');});
});
if($('#suFolder'))$('#suFolder').addEventListener('click',function(){
  if(!api||!api.musicOpen){toast('这个版本还不支持');return;}
  api.musicOpen().then(function(r){
    if(r&&!r.ok&&r.error)toast('打不开文件夹：'+r.error);
    else toast('音乐都放在 music 文件夹里，拖进去就行');
  });
});
/* 从文件夹拖完歌切回来：提醒卡还开着就顺手刷新，不用重开 */
window.addEventListener('focus',function(){
  if(suBg&&suBg.classList.contains('on'))suRefreshList();
});

if(api&&api.onStandUpShow)api.onStandUpShow(openStandup);
if(api&&api.onStandUpState)api.onStandUpState(paintStandup);
if(api&&api.standupGet)api.standupGet().then(paintStandup);
suRefreshList();

/* ═══ 头图信息：全部取自真实数据，不再写死 ═══ */
function two(n){return n<10?'0'+n:''+n;}
function cjkToDate(v){
  var m=/^(\d{4})\.(\d{2})\.(\d{2})/.exec(v||'');
  if(!m)return null;
  var d=new Date(+m[1],+m[2]-1,+m[3]);
  return isNaN(d.getTime())?null:d;
}
/* 练习第几天：以最早一条数据为起点，没有数据就算第 1 天 */
function practiceDayNo(){
  var min=null;
  S.journals.forEach(function(j){var d=cjkToDate(j.date);if(d){var t=d.getTime();if(min===null||t<min)min=t;}});
  S.ledger.forEach(function(e){if(e.ts&&(min===null||e.ts<min))min=e.ts;});
  S.moodLog.forEach(function(e){if(e.ts&&(min===null||e.ts<min))min=e.ts;});
  if(min===null)return 1;
  var d0=new Date(min);d0=new Date(d0.getFullYear(),d0.getMonth(),d0.getDate());
  return Math.max(1,Math.round((TODAY().getTime()-d0.getTime())/86400000)+1);
}
function paintHeader(){
  var t=TODAY(),n=practiceDayNo();
  var wd=['周日','周一','周二','周三','周四','周五','周六'][t.getDay()];
  var ds=t.getFullYear()+'.'+two(t.getMonth()+1)+'.'+two(t.getDate());
  var md=$('.mast-date');
  if(md){
    /* 日期下面那句：不放统计，放每日轮换的坤味标语（按日期取模，同一天固定同一句） */
    var TAGS=['鸡你太美，日子也得美','你干嘛～哎哟，又认真了一天','两年半的经验，全都用在今天',
      '小黑子勿扰，本坤专注打卡','食不食油饼？先把待办清了','律动不停，日报不停','今天也要 全·能·输·出'];
    var tag=TAGS[(t.getFullYear()*372+(t.getMonth()+1)*31+t.getDate())%TAGS.length];
    md.innerHTML='<b>'+ds+' '+wd+'</b><br>'+tag;
  }
  var gr=$('#greet');
  if(gr){var hh=new Date().getHours();
    gr.textContent=(hh>=5&&hh<11)?'早安':(hh>=11&&hh<14)?'午安':(hh>=14&&hh<18)?'下午好':(hh>=18&&hh<23)?'晚上好':'夜深了';}
  var pno=$('.poster-head em');if(pno)pno.textContent='NO.'+n;
  var ta=$('#journal');
  if(ta&&!ta.value)ta.placeholder=ds+' '+wd+'\n今天完成了…';
}
/* ═══════════ 新版本首次启动的更新介绍 ═══════════
   文案由用户定稿后再发版。key 必须与 package.json 的 version 完全一致，
   发版前把新版本号补进来即可；没有对应文案的版本不会弹窗。
   首次接入（老数据没有 seenVersion）静默记为已看，不弹，避免老用户被旧版本说明打扰。 */
var RELEASE_NOTES={
  '3.0.1':{
    date:'2026.11.16',
    items:[
      '今日计划和阶段目标两侧的翻页箭头换了新动画：墨黑环淡出、球场橙环扩散，箭头顺着翻页方向滑出去，全程不会消失',
      '计划与目标卡片做成玻璃质感，半透明能看见底下的纸纹',
      '「来一段 / 加一个」换成新样式：浅紫底配墨黑描边，鼠标划过文字隐去、铅笔滑到中间',
      '阶段目标的「短期 / 中期 / 长期」叠成三块小卡片，鼠标扫过扇形展开，位置挪到标题行正中',
      '历史档案入口搬到概览区「历史累计」那一格，点它就能翻旧账',
      '心情日记的列表改成跟工作日报一样的卡片，日期格式和字号都统一了，两个模块的区域分布也对齐',
      '新版本第一次打开会弹一次「这次更新了什么」，看完记下版本，下次不再打扰',
      '检查更新时能看到新版本都改了什么，点「下载并更新」直接下载，全程有进度和转圈提示',
      '顺手瘦身：去掉标题栏的「已完成」数字、卡片上的「点这里看备注」、详情页的返回按钮、心情日记底部的统计栏'
    ]
  }
};
function showWhatsNew(ver,note){
  var bg=$('#wnBg');if(!bg)return;
  $('#wnVer').textContent='v'+ver;
  $('#wnDate').textContent=(note&&note.date)||'';
  $('#wnList').innerHTML=((note&&note.items)||[]).map(function(t){return '<li>'+esc(t)+'</li>';}).join('');
  bg.classList.add('on');
}
function markSeenVersion(ver){
  S.settings=S.settings||{};
  S.settings.seenVersion=ver||'';
  save();
}
function maybeShowWhatsNew(){
  var ver=(window.todoAPI&&window.todoAPI.appVersion)||'';
  if(!ver)return;
  var seen=(S.settings&&S.settings.seenVersion)||'';
  if(!seen){markSeenVersion(ver);return;}   /* 老数据首次接入：只记版本，不弹 */
  if(seen!==ver){
    /* 有文案就弹；没写文案的版本也照样记下，避免下次升级时基准错位 */
    if(RELEASE_NOTES[ver])showWhatsNew(ver,RELEASE_NOTES[ver]);
    markSeenVersion(ver);
  }
}
var wnOkBtn=$('#wnOk');
if(wnOkBtn)wnOkBtn.addEventListener('click',function(){
  markSeenVersion((window.todoAPI&&window.todoAPI.appVersion)||'');
  $('#wnBg').classList.remove('on');
});
function bootRender(){
  applyNavOrder();   /* 先按保存的顺序重排侧栏导航（不改节点只移动，click 绑定仍有效） */
  renderTodos();renderIdeas();renderLedger();renderMood();
  renderJournals();     /* 数据是异步取回的，启动时必须重画一次历史日报 */
  paintHolidayCard();
  paintHeader();
  renderCal();         /* 顶层那次渲染时数据还没回来，这里按归档数据补上日期标记 */
  setTimeout(replayViewAnim,60);
  maybeShowWhatsNew();   /* 新版本首次启动：先把界面画好，再弹更新说明 */
}
/* 启动：先把数据取回来再渲染（文件存储是异步的，不能像 localStorage 那样同步读） */
(function boot(){
  if(!api||!api.loadData){ bootRender(); syncSettingsUI(); return; }
  api.loadData().then(function(res){
    var d=res&&res.data?res.data:res;
    if(d&&typeof d==='object')S=Object.assign(S,d);
    var rolled=rollPlanDay();          /* 跨天：先归档昨天，再渲染今天 */
    /* 新装已从空白开始：不再灌演示数据。
       历史上这里会调演示数据逻辑，给新用户造出 12 条假待办、假账本、假打卡，
       导致「新装用户什么都没建，概览却显示 3 条 / 第 31 天练习」。
       seeded 仍要置 1，否则每次启动都会重新判定为新装。老用户 seeded=true，行为不变。 */
    var fresh=!S.seeded;
    if(fresh)S.seeded=1;
    var cleaned=cleanLegacyDemo();     /* 一次性清掉历史版本灌进来的演示数据（只删完全匹配种子的条目） */
    bootRender();syncSettingsUI();
    if(rolled||fresh||cleaned)save();
  }).catch(function(){ bootRender();syncSettingsUI(); });
})();
/* 跨零点不关窗：每分钟检查一次日期，变了立刻归档（不重启也不丢快照），
   同时把日历基准日、归档标记、页眉日期/标语一起刷新。 */
setInterval(function(){
  if(rollPlanDay()){
    CAL_TODAY=TODAY();
    save();renderTodos();paintHolidayCard();renderCal();paintHeader();
  }
},60000);

/* ═══════════════ 3.0.0 产品化：无边框窗口控制 ═══════════════
   拖拽完全交给主进程（它读真实屏幕光标算位移），渲染层只负责
   「是否真的拖动了」的门槛与贴边预览，避免 DPI 缩放下窗口越拖越大。 */
var DRAG_MIN=6,SNAP_EDGE=8,winDrag=null;
var hasWin=!!(api&&api.winControl);
var titlebar=$('.masthead');
function showSnap(side){var el=$('#snap-preview');if(!el)return;el.className=side?'show '+side:'';}
function hideSnap(){var el=$('#snap-preview');if(el)el.className='';}
function detectSnap(x,y,dx,dy){
  var d=winDrag;if(!d||!d.moved)return null;
  var s=window.screen;
  var L=s.availLeft,T=s.availTop,R=L+s.availWidth,B=T+s.availHeight;
  var nL=x<=L+SNAP_EDGE,nR=x>=R-SNAP_EDGE,nT=y<=T+SNAP_EDGE,nB=y>=B-SNAP_EDGE;
  var side=null;
  if(nT&&nL&&dy<0)side='top-left';
  else if(nT&&nR&&dy<0)side='top-right';
  else if(nB&&nL)side='bottom-left';
  else if(nB&&nR)side='bottom-right';
  else if(nL&&dx<0)side='left';
  else if(nR&&dx>0)side='right';
  else if(nT&&dy<-DRAG_MIN)side='top';
  d.snap=side;showSnap(side);return side;
}
function updateMaxBtn(){
  var b=$('#win-max');if(!b||!hasWin)return;
  api.winControl('is-maximized').then(function(r){
    var on=!!(r&&r.ok&&r.value);
    b.classList.toggle('is-max',on);
    b.title=on?'还原':'最大化';
  });
}
['win-min','win-max','win-close'].forEach(function(id){
  var el=$('#'+id);if(!el)return;
  el.addEventListener('click',function(e){
    e.stopPropagation();
    if(!hasWin)return;
    var act=id==='win-min'?'minimize':(id==='win-max'?'toggle-maximize':'close');
    api.winControl(act).then(function(){if(id==='win-max')setTimeout(updateMaxBtn,40);});
  });
});
if(titlebar&&hasWin){
  titlebar.addEventListener('dblclick',function(e){
    if(e.target.closest('.wbtns')||e.target.closest('.input-container'))return;
    api.winControl('toggle-maximize').then(updateMaxBtn);
  });
  var dragPending=false;
  function onMove(e){
    var d=winDrag;if(!d||!d.started)return;
    var dx=e.screenX-d.sx,dy=e.screenY-d.sy;
    if(!d.moved){
      if(Math.abs(dx)<DRAG_MIN&&Math.abs(dy)<DRAG_MIN)return;
      d.moved=true;
    }
    detectSnap(e.screenX,e.screenY,dx,dy);
    if(dragPending)return;
    dragPending=true;
    requestAnimationFrame(function(){
      dragPending=false;
      if(winDrag===d)api.winControl('drag-move');
    });
  }
  function onUp(){
    document.removeEventListener('mousemove',onMove);
    document.removeEventListener('mouseup',onUp);
    window.removeEventListener('blur',onUp);
    var d=winDrag,side=d&&d.moved?d.snap:null;
    hideSnap();winDrag=null;
    if(d)api.winControl('drag-end',{side:side}).then(updateMaxBtn,updateMaxBtn);
  }
  titlebar.addEventListener('mousedown',function(e){
    if(e.button!==0)return;
    if(e.target.closest('.wbtns')||e.target.closest('.input-container')||e.target.closest('.tag'))return;
    var d={sx:e.screenX,sy:e.screenY,snap:null,moved:false,started:false};
    winDrag=d;
    api.winControl('drag-start').then(function(r){
      if(r&&r.ok&&winDrag===d)d.started=true;
    });
    document.addEventListener('mousemove',onMove);
    document.addEventListener('mouseup',onUp);
    window.addEventListener('blur',onUp);
  });
}
if(hasWin)updateMaxBtn();

/* 最大化/还原现在是主进程逐帧改窗口尺寸（每帧都会重排整页）。这 300ms 里给 body 挂
   win-animating：暂停所有装饰动效（球弹跳/金币/彩虹弧…）与背景粒子，把帧预算全部让给
   布局重排，动画才不会一顿一顿。挂的是 class，结束自动摘掉，不需要还原任何状态。 */
if(hasWin&&api.onWinAnim){
  api.onWinAnim(function(on){document.body.classList.toggle('win-animating',!!on);});
}

/* ═══════════════ 检查更新 ═══════════════ */
var upInfo=null;
function fmtMB(n){return (n/1048576).toFixed(1)+' MB';}

/* 更新说明解析：支持 markdown 风格的标题行（## xxx）与列表行（- xxx），
   解析成 [{h:1/0, t:'文字'}]，交给弹窗渲染成圆点列表。 */
function parseNotes(raw){
  var lines=String(raw||'').split(/\r?\n/),out=[];
  for(var i=0;i<lines.length;i++){
    var s=lines[i].trim();
    if(!s)continue;
    if(/^#{1,6}\s*/.test(s)){
      s=s.replace(/^#{1,6}\s*/,'');
      if(s)out.push({h:1,t:s});
      continue;
    }
    out.push({h:0,t:s.replace(/^[-*•·]\s*/,'')});
  }
  return out;
}

/* 按钮忙碌态：转圈 loading + 文案切换，任何失败都要能回到可点状态。
   更新过程中「先不更新」也一起锁住 —— 关掉弹窗只会让人看不到进度。 */
function setUpBusy(on,label){
  var btn=$('#upNow'),txt=$('#upNowTxt'),later=$('#upLater'),box=$('.up-box');
  if(!btn)return;
  btn.disabled=!!on;
  if(later)later.disabled=!!on;
  if(box){if(on)box.classList.add('busy');else box.classList.remove('busy');}
  if(on)btn.classList.add('loading');else btn.classList.remove('loading');
  if(txt)txt.textContent=label||(on?'正在更新…':'下载并更新');
}

function openUpdate(info){
  upInfo=info||{};
  var bg=$('#updateBg');
  if(!bg)return;
  $('#upVer').textContent=upInfo.version||'—';
  $('#upDate').textContent=upInfo.publishedAt||'';
  var ul=$('#upNotes');
  ul.innerHTML='';
  var items=parseNotes(upInfo.notes||'');
  if(!items.length)items=[{h:0,t:'这次更新没有写说明。'}];
  for(var i=0;i<items.length;i++){
    var li=document.createElement('li');
    if(items[i].h)li.className='up-h';
    li.textContent=items[i].t;
    ul.appendChild(li);
  }
  $('#upBar').style.width='0%';
  $('#upTip').textContent='';
  setUpBusy(false);
  bg.classList.add('on');
}
function closeUpdate(){var bg=$('#updateBg');if(bg)bg.classList.remove('on');}
function renderUpProgress(p){
  if(!p)return;
  var bar=$('#upBar'),tip=$('#upTip'),pct=0,txt='';
  if(p.phase==='download'){
    pct=p.size?Math.round((p.loaded||0)/p.size*100):0;
    txt='正在下载 '+pct+'%'+(p.size?('（'+fmtMB(p.loaded||0)+' / '+fmtMB(p.size)+'）'):'');
    setUpBusy(true,'更新中 '+pct+'%');
  }else if(p.phase==='unzip'){
    pct=100;txt='正在解压覆盖旧版本…';setUpBusy(true,'解压中…');
  }else if(p.phase==='restart'){
    pct=100;txt='装好了，正在重启…';setUpBusy(true,'重启中…');
  }
  if(tip)tip.textContent=txt;
  if(bar)bar.style.width=pct+'%';
}
var upLater=$('#upLater'),upNow=$('#upNow'),setUpdateBtn=$('#setUpdate');
if(upLater)upLater.addEventListener('click',function(){
  /* 「先不更新」不是单纯关弹窗：记住这个版本，自动检查不再为它打扰。
     想升了随时点设置里的「开团」，手动检查不受这个标记影响。 */
  var v=(upInfo&&upInfo.version)||'';
  if(v&&api&&api.skipUpdate){
    api.skipUpdate(v).then(function(r){
      if(r&&r.ok!==false)toast('先不更新 · 这个版本不再提醒');
    }).catch(function(){});
  }
  closeUpdate();
});
if($('#updateBg'))$('#updateBg').addEventListener('click',function(e){
  if(e.target===this&&!($('#upNow')&&$('#upNow').classList.contains('loading')))closeUpdate();
});
if(upNow)upNow.addEventListener('click',function(){
  if(!api||!api.startUpdate){toast('这个功能只在桌面客户端里可用');return;}
  if(upNow.classList.contains('loading'))return;
  setUpBusy(true,'准备下载…');
  if($('#upBar'))$('#upBar').style.width='0%';
  if($('#upTip'))$('#upTip').textContent='正在连接更新服务器…';
  api.startUpdate().then(function(r){
    if(r&&r.ok===false){
      setUpBusy(false,'重试');
      if($('#upTip'))$('#upTip').textContent='更新失败：'+(r.error||'网络不通，稍后再试');
    }else if($('#upTip')){
      $('#upTip').textContent='装好了，正在重启…';
      setUpBusy(true,'重启中…');
    }
  }).catch(function(){
    setUpBusy(false,'重试');
    if($('#upTip'))$('#upTip').textContent='更新失败，可能是网络问题';
  });
});
if(api&&api.onUpdateProgress)api.onUpdateProgress(renderUpProgress);
if(api&&api.onUpdateAvailable)api.onUpdateAvailable(function(info){openUpdate(info);});

/* 检查更新：设置里的「开团」和失败弹窗的「再试一次」共用，避免两份逻辑走偏。
   onDone 用来在检查结束后复位按钮（失败弹窗那条要恢复可点）。 */
function doCheckUpdate(onDone){
  if(!api||!api.checkUpdate){toast('这个功能只在桌面客户端里可用');if(onDone)onDone();return;}
  api.checkUpdate().then(function(r){
    if(onDone)onDone();
    if(!r||r.ok===false){toast('连不上更新服务器，待会儿再试');return;}
    if(r.hasUpdate){openUpdate(r.info||{version:r.latest});}
    else toast('已经是最新的 '+r.current+' 啦 🏀');
  }).catch(function(){
    if(onDone)onDone();
    toast('连不上更新服务器，待会儿再试');
  });
}
if(setUpdateBtn)setUpdateBtn.addEventListener('click',function(){
  setUpdateBtn.disabled=true;setUpdateBtn.textContent='开团中';
  doCheckUpdate(function(){setUpdateBtn.disabled=false;setUpdateBtn.textContent='开团';});
});

/* 更新回滚提示：主进程检测到 update-failed.flag 后推过来，用应用内弹窗显示。
   取代原来的原生 dialog —— 原生弹窗跟漫画风是两套语言，用户反馈太丑。 */
function openUpdateFail(payload){
  var bg=$('#failBg');if(!bg)return;
  var info=(payload&&payload.info)||'';
  $('#failLog').textContent=info?('失败记录 · '+info):'';
  bg.classList.add('on');
}
function closeUpdateFail(){var bg=$('#failBg');if(bg)bg.classList.remove('on');}
if(api&&api.onUpdateRollback)api.onUpdateRollback(function(payload){openUpdateFail(payload);});
var failLater=$('#failLater'),failRetry=$('#failRetry');
if(failLater)failLater.addEventListener('click',closeUpdateFail);
if(failRetry)failRetry.addEventListener('click',function(){
  closeUpdateFail();
  failRetry.disabled=true;
  doCheckUpdate(function(){failRetry.disabled=false;});
});

/* 弹窗性能：打开时暂停背景常驻循环动效（hero 图标 / 拍球 / 顶栏标签）。
   4 个 overlay（modal/confirm/settings/update）各自开关，用 MutationObserver 统一同步
   body.modal-open，避免在每个 open/close 处重复写同一段逻辑；只监听 class 属性且只处理
   .modal-bg 自身，成本可忽略。 */
(function(){
  function sync(){document.body.classList.toggle('modal-open',!!document.querySelector('.modal-bg.on'));}
  try{
    var mo=new MutationObserver(function(recs){
      for(var i=0;i<recs.length;i++){
        if(recs[i].target.classList&&recs[i].target.classList.contains('modal-bg')){sync();return;}
      }
    });
    mo.observe(document.body,{subtree:true,attributes:true,attributeFilter:['class']});
  }catch(e){}
  sync();
})();

/* ═══════════════ 小工具 · 计算器 ═══════════════
   纯临时状态，不进 S、不落盘 —— 关掉重开从 0 开始，符合工具类预期，
   也不碰 data-layer.js / SCHEMA_VERSION（线上 3.0.1 老用户升级后数据一字节不动）。
   两层结构：工具箱入口 .tool-home ⇄ 计算器 .calc-app，靠 hidden 切换，不走 switchView。 */
(function(){
  var home=$('#toolHome'),app=$('#calcApp');
  if(!home||!app)return;
  var vEl=$('#calcValue'),eEl=$('#calcExpr');

  // 计算器状态：acc=累积值(数字)，cur=当前输入(字符串)，op=待算运算符，
  // expr=等号上方那行小字，fresh=下一数字是否清空当前输入，lastOp/lastVal 支持连按等号。
  var acc=null,cur='0',op=null,expr='',fresh=true,lastOp=null,lastVal=null;

  function fmt(n){
    if(!isFinite(n))return '错误';
    // 抹掉 0.1+0.2 这类浮点尾数：保留 12 位有效数字后再转字符串
    var s=Number(n.toPrecision(12)).toString();
    if(s.length>15)s=Number(n.toExponential(8)).toString();
    return s;
  }
  function readableCur(){return cur;}
  function render(){
    vEl.textContent=readableCur();
    eEl.innerHTML=expr?escapeHtml(expr):'&nbsp;';
  }
  function escapeHtml(s){return String(s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function setExpr(t){expr=t;}

  function inputDigit(d){
    if(fresh){cur=(d==='.'?'0.':d);fresh=false;}
    else{
      if(d==='.'){if(cur.indexOf('.')>=0)return;cur+='.';}
      else{cur=(cur==='0'?d:cur+d);}
    }
    if(cur.length>15)cur=cur.slice(0,15);
    render();
  }
  function compute(a,b,o){
    switch(o){
      case '+':return a+b;
      case '-':return a-b;
      case '*':return a*b;
      case '/':return b===0?NaN:a/b;
    }
    return b;
  }
  function doOp(nextOp){
    var v=parseFloat(cur);
    if(op!==null&&!fresh){
      var r=compute(acc,v,op);
      if(!isFinite(r)){cur='错误';acc=null;op=null;fresh=true;setExpr('');render();return;}
      acc=r;cur=fmt(r);
    }else{
      acc=v;
    }
    op=nextOp;fresh=true;lastOp=null;
    setExpr(fmt(acc)+' '+({'+':'+','-':'−','*':'×','/':'÷'}[nextOp]||''));
    render();
  }
  function equals(){
    var v=parseFloat(cur);
    var o=op!==null?op:lastOp;
    var base=op!==null?acc:(lastVal!==null?lastVal:v);
    if(o===null||!isFinite(base))return;
    var r=compute(base,v,o);
    if(!isFinite(r)){cur='错误';acc=null;op=null;fresh=true;lastOp=null;lastVal=null;setExpr('');render();return;}
    setExpr(fmt(base)+' '+({'+':'+','-':'−','*':'×','/':'÷'}[o]||'')+' '+fmt(v)+' =');
    cur=fmt(r);acc=null;op=null;fresh=true;
    lastOp=o;lastVal=v;   // 连按 = → 用同一个运算符和最后的数继续算
    render();
  }
  function pct(){
    var v=parseFloat(cur);
    // 有运算符时按「acc 的百分比」算（如 200 + 10% = 220），否则按本身的 1/100
    if(op!==null&&acc!==null)v=acc*v/100;
    else v=v/100;
    cur=fmt(v);fresh=false;render();
  }
  function sign(){
    if(cur==='0'||cur==='错误')return;
    cur=cur.charAt(0)==='-'?cur.slice(1):'-'+cur;
    render();
  }
  function backspace(){
    if(fresh)return;
    cur=cur.length<=1||(cur.length===2&&cur.charAt(0)==='-')?'0':cur.slice(0,-1);
    render();
  }
  function clearAll(){acc=null;cur='0';op=null;expr='';fresh=true;lastOp=null;lastVal=null;render();}

  function press(k){
    if(k==='ac'){clearAll();return;}
    if(k==='sign'){sign();return;}
    if(k==='pct'){pct();return;}
    if(k==='back'){backspace();return;}
    if(k==='='){equals();return;}
    if(k==='+'||k==='-'||k==='*'||k==='/'){doOp(k);return;}
    if(k==='.'){inputDigit('.');return;}
    if(/^\d$/.test(k)){inputDigit(k);return;}
  }

  // 按钮点击（事件委托，键盘外的所有键）
  $('#calcKeys').addEventListener('click',function(e){
    var b=e.target.closest('[data-k]');if(b)press(b.dataset.k);
  });
  // 进入 / 返回
  document.querySelectorAll('[data-tool]').forEach(function(card){
    card.addEventListener('click',function(){
      if(card.dataset.tool!=='calc')return;
      clearAll();home.hidden=true;app.hidden=false;
      replayViewAnim();
    });
  });
  $('#calcBack').addEventListener('click',function(){app.hidden=true;home.hidden=false;});

  // 键盘：只在计算器面板可见时接管；目标落在输入框/文本域时先让位
  document.addEventListener('keydown',function(e){
    if(app.hidden||!$('#calcApp').offsetParent)return;
    var t=e.target&&e.target.tagName;
    if(t==='INPUT'||t==='TEXTAREA')return;
    var k=e.key;
    var map={Enter:'=',Escape:'ac',Backspace:'back','×':'*','÷':'/','−':'-'};
    k=map[k]||k;
    if(/^[0-9]$/.test(k)||k==='.'||k==='+'||k==='-'||k==='*'||k==='/'||k==='='||k==='ac'||k==='back'){
      e.preventDefault();press(k);
    }
    // % 键（Shift+5）单独放行
    if(k==='%'){e.preventDefault();press('pct');}
  });

  render();
})();

/* ═══════════════ 侧栏导航：手动拖动排序 ═══════════════
   6 个 [data-go] 按钮按用户拖出的顺序排列，顺序存 S.settings.navOrder（数据层已做
   白名单归一化，老用户无该字段时用默认顺序，不碰核心数据、不升 SCHEMA_VERSION）。
   只移动现有节点、不重建 → 原有的 click→switchView 绑定天然保留。 */
function applyNavOrder(){
  var nav=$('#nav');if(!nav)return;
  var order=(S.settings&&S.settings.navOrder)||[];
  if(!Array.isArray(order)||!order.length)return;
  var byKey={};
  Array.prototype.forEach.call(nav.querySelectorAll('[data-go]'),function(b){byKey[b.dataset.go]=b;});
  order.forEach(function(k){if(byKey[k])nav.appendChild(byKey[k]);});
}
(function(){
  var nav=$('#nav');if(!nav)return;
  var THRESH=5,drag=null,suppressClick=false,raf=0;
  // 弹簧参数：stiff 越大回弹越快，damp 越小晃得越久。取一组手感稳、收敛快的。
  var STIFF=0.22,DAMP=0.74,EPS=0.4;
  function items(){return Array.prototype.slice.call(nav.querySelectorAll('[data-go]'));}

  function springStep(st,target){
    // st={x,v}：x=当前位移(px)，v=速度。向 target 逼近，返回是否已稳定。
    var d=target-st.x;
    st.v=(st.v+d*STIFF)*DAMP;
    st.x+=st.v;
    if(Math.abs(d)<EPS&&Math.abs(st.v)<EPS){st.x=target;st.v=0;return true;}
    return false;
  }

  nav.addEventListener('pointerdown',function(e){
    if(e.button!==0||!e.isPrimary)return;
    var grip=e.target.closest('.nav-grip');
    if(!grip)return;
    var btn=grip.closest('[data-go]');
    if(!btn||!nav.contains(btn))return;
    drag={btn:btn,id:e.pointerId,startY:e.clientY,py:e.clientY,moved:false,
          list:null,origIdx:-1,H:0,ph:null,offs:[],springs:[],slot:0};
    try{btn.setPointerCapture(e.pointerId);}catch(_){}
  });

  function begin(){
    var btn=drag.btn,list=items(),idx=list.indexOf(btn);
    if(idx<0)return false;
    var rects=list.map(function(b){return b.getBoundingClientRect();});
    // 行距：优先用相邻 top 差，兜底用自身高度
    var H=rects.length>1?Math.abs(rects[1].top-rects[0].top):rects[0].height+8;
    if(!(H>0))H=rects[0].height+8;
    // 占位符：顶住被拖项原位（被拖项 absolute 脱离流后，占位补上，布局不塌陷）
    var ph=document.createElement('div');ph.className='nav-ph';
    ph.style.height=rects[idx].height+'px';
    btn.parentNode.insertBefore(ph,btn.nextElementSibling);
    // 每项的自然 top 必须在「占位符插入后」读取，这样 offs 就是最终布局基准
    var others=list.filter(function(b){return b!==btn;});
    var offs=others.map(function(b){return b.getBoundingClientRect().top;});
    drag.list=list;drag.origIdx=idx;drag.H=H;drag.ph=ph;drag.offs=offs;
    drag.others=others;
    // 每项的弹簧状态：x=相对自然位的位移
    drag.springs=others.map(function(){return {x:0,v:0};});
    // 被拖项脱离文档流，浮在原地，尺寸锁死。absolute 相对 nav(relative)，坐标要换算
    var r=rects[idx],nr=nav.getBoundingClientRect();
    btn.classList.add('dragging');
    btn.style.width=r.width+'px';btn.style.height=r.height+'px';
    btn.style.left=(r.left-nr.left)+'px';btn.style.top=(r.top-nr.top)+'px';
    document.body.classList.add('nav-dragging','shoot-frozen');
    drag.slot=slotFor(drag.py);
    return true;
  }

  // 根据指针 Y 算目标槽位 k（插入到 others 的第 k 位）。
  // 参照系用固定的自然位 offs，不能叠加弹簧位移——否则「判定→位移→再判定」会来回震荡。
  function slotFor(py){
    var best=drag.others.length;
    for(var i=0;i<drag.offs.length;i++){
      if(py<drag.offs[i]+drag.H/2){best=i;break;}
    }
    return best;
  }

  function tick(){
    if(!drag||!drag.moved){return;}
    // 目标槽位每帧重算 —— 指针停哪，目标就停哪
    drag.slot=slotFor(drag.py);
    // 被拖项浮空跟随：直接 translateY 位移（保留 CSS 里的 scale）
    var dy=drag.py-drag.startY;
    drag.btn.style.transform='translateY('+dy+'px) scale(1.06)';
    // 让位只发生在「原位 origIdx」与「落点 slot」之间的那段，其余项一律回自然位。
    //   k<origIdx（往上拖）: others 中 [k,origIdx) 段下移 +H
    //   k>origIdx（往下拖）: others 中 [origIdx,k) 段上移 -H
    //   k==origIdx（按住不动）: 全部 0 —— 其它项不下移
    // 全程只改 transform，不碰 DOM 顺序；弹簧逐帧逼近，指针停半路就停半路。
    var k=drag.slot,o=drag.origIdx,H=drag.H;
    drag.others.forEach(function(b,i){
      var target=0;
      if(k<o&&i>=k&&i<o)target=H;
      else if(k>o&&i>=o&&i<k)target=-H;
      var st=drag.springs[i];
      springStep(st,target);
      b.style.transform='translateY('+st.x+'px)';
    });
    raf=requestAnimationFrame(tick);
  }

  nav.addEventListener('pointermove',function(e){
    if(!drag||e.pointerId!==drag.id)return;
    drag.py=e.clientY;
    if(!drag.moved){
      if(Math.abs(e.clientY-drag.startY)<THRESH)return;
      drag.moved=true;
      if(!begin()){drag.moved=false;return;}
      raf=requestAnimationFrame(tick);
    }
    if(e.cancelable)e.preventDefault();
  });

  function endDrag(e){
    if(!drag||e.pointerId!==drag.id)return;
    var d=drag;drag=null;cancelAnimationFrame(raf);
    var moved=d.moved,btn=d.btn;
    try{if(btn.hasPointerCapture(e.pointerId))btn.releasePointerCapture(e.pointerId);}catch(_){}
    if(!moved)return;   // 纯点击 → 交给 click 切视图
    // 先确定最终顺序（去掉被拖项后，插到第 slot 位）
    var k=d.slot,others=d.others;
    var newList=others.slice();newList.splice(k,0,btn);
    // 清浮空态与所有 transform，恢复自然流
    btn.classList.remove('dragging');
    btn.style.transform='';btn.style.width='';btn.style.height='';btn.style.left='';btn.style.top='';
    others.forEach(function(b){b.style.transform='';});
    if(d.ph&&d.ph.parentNode)d.ph.parentNode.removeChild(d.ph);
    document.body.classList.remove('nav-dragging');   // shoot-frozen 保留到下次切视图
    // 一次性重排 DOM 到最终顺序（只移动现有节点，click 绑定保留）
    newList.forEach(function(b){nav.appendChild(b);});
    suppressClick=true;
    setTimeout(function(){suppressClick=false;},0);
    var order=newList.map(function(b){return b.dataset.go;});
    S.settings=S.settings||{};S.settings.navOrder=order;save();
  }
  nav.addEventListener('pointerup',endDrag);
  nav.addEventListener('pointercancel',endDrag);
  nav.addEventListener('click',function(e){
    if(suppressClick){e.stopPropagation();e.preventDefault();suppressClick=false;}
  },true);
})();

/* ── Esc 兜底关闭 ─────────────────────────────────────────────
   11-25 用户定：详情弹窗不再摆「关闭」按钮 —— 点空白处已经能关，多一个按钮是重复动作。
   于是键盘用户需要一条等价的路：Esc 关「最上面那一层」。
   确认弹窗 / 提醒间隔弹窗各自有 Esc 处理，这里遇到它们开着就让开，避免一次按掉两层。
   更新弹窗在下载中不许关（跟点遮罩的规则一致）。 */
document.addEventListener('keydown',function(e){
  /* 确认弹窗、提醒间隔弹窗的 Esc 比这里先注册，它们已经 preventDefault 就说明这层被吃掉了。
     光看「confirm 还开着没有」不行 —— 前一个处理器跑完时它已经关掉了，会连底下那层一起关。 */
  /* isComposing：中文输入法按 Esc 是取消候选词，这时不能顺手把弹窗关掉 */
  if(e.key!=='Escape'||e.defaultPrevented||e.isComposing)return;
  if(modalBg.classList.contains('on')){e.preventDefault();closeModal();return;}
  if(settingsBg.classList.contains('on')){e.preventDefault();settingsBg.classList.remove('on');return;}
  var up=$('#updateBg');
  if(up&&up.classList.contains('on')&&!($('#upNow')&&$('#upNow').classList.contains('loading'))){
    e.preventDefault();closeUpdate();
  }
});
