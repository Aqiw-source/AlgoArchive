'use strict';
(() => {
  const $ = (q, root = document) => root.querySelector(q);
  const main = $('#main');
  const modal = $('#modal');
  const csrf = $('meta[name="csrf-token"]').content;
  const userName = ($('meta[name="user-name"]')?.content || '本地用户').trim();
  const platforms = {codeforces: 'Codeforces', atcoder: 'AtCoder', acwing: 'AcWing', luogu: '洛谷', niuke: '牛客'};
  const platformSites = {codeforces:'https://codeforces.com/',atcoder:'https://atcoder.jp/',acwing:'https://www.acwing.com/',luogu:'https://www.luogu.com.cn/',niuke:'https://ac.nowcoder.com/'};
  function platformSiteLinks(key) {
    const url=platformSites[key];
    if (!url || window.__DEMO_VERSION__) return '';
    return `<span class="platform-site-links"><a class="text-link" href="${url}" target="_blank" rel="noopener noreferrer" aria-label="在新标签页打开${esc(platforms[key])}官网">${icon('external')}官网</a><button type="button" class="text-link" data-copy-platform-site="${key}" aria-label="复制${esc(platforms[key])}官网链接">${icon('copy')}复制链接</button></span>`;
  }
  const platformIdentities = {...platforms,lanqiao:'蓝桥杯',hdu:'HDU',matiji:'码蹄集',leetcode:'力扣',poj:'POJ'};
  const knownPlatform = value => Object.prototype.hasOwnProperty.call(platformIdentities, value);
  const platformKey = value => {
    const key=String(value || '').trim().toLowerCase();
    if(key==='acwing')return 'acwing';
    if(key==='洛谷')return 'luogu';
    if(key==='牛客'||key==='nowcoder')return 'niuke';
    if(['蓝桥杯','蓝桥','lanqiaobei'].includes(key))return 'lanqiao';
    if(['hduoj','杭电','杭州电子科技大学'].includes(key))return 'hdu';
    if(['码蹄集','码蹄'].includes(key))return 'matiji';
    if(['力扣','leetcode.cn','leetcode.com'].includes(key))return 'leetcode';
    if(key==='poj.org')return 'poj';
    return key;
  };
  const platformLabel = value => {
    const key=platformKey(value);
    return knownPlatform(key) ? platformIdentities[key] : value || '';
  };
  const canonicalPlatformValue = value => {
    const key=platformKey(value);
    return knownPlatform(key) ? platformIdentities[key] : String(value||'').trim();
  };
  const languages = {cpp: 'C++', python: 'Python', java: 'Java', other: '其他'};
  // The demo bootstrap consumes its fixture before app.js, but retains the version marker.
  const localStudy = !window.__DEMO_VERSION__;
  const demoSaveNotice = '改动仅在当前页面有效，刷新后重置。';
  const editorSavedLabel = localStudy ? '已保存到本地' : '本页已暂存，刷新后重置';
  const draftSavedLabel = localStudy ? '草稿已保存' : '草稿已暂存，刷新后重置';
  const studyLabels = {unseen:'未做', todo:'待补', done:'已通过'};
  const studyStatus = p => Object.hasOwn(studyLabels,p.study_status) ? p.study_status : 'unseen';
  const extensions = {cpp: '.cpp', python: '.py', java: '.java', other: '.txt'};
  const fileLikeDomainSuffixes = new Set(['c','cc','cfg','cpp','css','csv','dll','exe','h','hpp','htm','html','ico','ini','java','jpeg','jpg','js','json','jsx','log','md','pdf','png','py','rar','svg','toml','ts','tsx','txt','webp','yaml','yml','zip','7z']);
  const schemelessDomainPattern = /^(?=.{4,2048}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9-]+)(?::[0-9]{1,5})?(?:[/?#][^\s]*)?$/;
  const normalizeURLInput = value => {
    let candidate=String(value??'').trim();
    if(schemelessDomainPattern.test(candidate)){
      const hostname=candidate.split(/[/?#]/,1)[0].split(':')[0];
      const suffix=hostname.split('.').pop().toLocaleLowerCase();
      if(!fileLikeDomainSuffixes.has(suffix))candidate=`https://${candidate}`;
    }
    return candidate;
  };
  const PLAYGROUND_DRAFT_KEY = 'algoarchive.compiler-playground.v1';
  const PLAYGROUND_LOCK_KEY = 'algoarchive.playground-code-lock';
  const MAX_CPH_CASE_BYTES = 1024 * 1024;
  const MAX_CPH_SUITE_BYTES = 2 * 1024 * 1024;
  const PLAYGROUND_DEFAULT_CODE = '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    return 0;\n}\n';
  const appAssetBase = new URL('.',document.currentScript.src);
  const sidebarArtImages = [
    {id:'library',label:'秋日书房',full:'sidebar-art-library.png',blended:'sidebar-art-library-blended.webp'},
    {id:'debug',label:'调试报错',full:'sidebar-art-debug.png',blended:'sidebar-art-debug-blended.webp'},
    {id:'thinking',label:'优化思路',full:'sidebar-art-thinking.png',blended:'sidebar-art-thinking-blended.webp'},
    {id:'celebration',label:'通过庆祝',full:'sidebar-art.png',blended:'sidebar-art-blended.webp'},
  ];
  const defaultSidebarArt = () => ({image:sidebarArtImages[0].id,hidden:false});
  const state = {contests: [], problems: [], algorithms: [], stats: null, profile: {name: '', avatar: ''}, route: '', editor: null, filter: {q: '', platform: '', contest: '', language: ''}, context: {}, busy: false, problemOrderVersion: 1, contestOrderVersion: 1, algorithmOrderVersion: 1, settings: null, backups: [], cph: {active: 0, results: {}, testedSignature: '', running: false, runId: ''}};
  state.sidebarArt=defaultSidebarArt();
  let stateGeneration=0;
  let sidebarArtKnown=false, sidebarArtPreferenceError='', sidebarArtImageError='', sidebarArtImageGeneration=0, sidebarArtRequested='';
  const artCacheKey='algoarchive.sidebar-art.v1';
  function cacheSidebarArt(){try{localStorage.setItem(artCacheKey,JSON.stringify(state.sidebarArt));}catch(_){} }
  try{const cached=JSON.parse(localStorage.getItem(artCacheKey));if(cached&&sidebarArtImages.some(a=>a.id===cached.image)&&typeof cached.hidden==='boolean'){state.sidebarArt=cached;sidebarArtKnown=true;}}catch(_){}
  let sidebarArtSaving=false;
  let sidebarArtRevision=0, sidebarArtReadGeneration=0, sidebarArtAppliedRead=0;
  let navigating = false;
  let renderNumber = 0;
  let settingsOpen = false;
  let settingsReady = false;
  let settingsRoute = '';
  let settingsBaseHash = '#home';
  let settingsHistoryDepth = 0;
  let settingsOpenGeneration = 0;
  let settingsFocusTimer = 0;
  let settingsFocus = '';
  let approvedProblemReturn=false;
  let problemPreviewFocus=null;
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const validAvatarData = v => typeof v === 'string' && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v);
  const avatarSource = v => typeof v === 'string' && (validAvatarData(v) || /^\/api\/profile\/avatar\?v=\d+$/.test(v)) ? v : '';
  function paintAvatar(el, avatar) {
    const image = avatarSource(avatar);
    el.textContent = '';
    el.classList.toggle('has-image', !!image);
    el.style.backgroundImage = image ? `url("${image}")` : '';
  }
  function renderProfile(profile=state.profile) {
    const name = String(profile?.name || userName || '本地用户').trim() || '本地用户';
    paintAvatar($('#profile-avatar'), profile?.avatar);
    $('#profile-name').textContent = name;
  }
  renderProfile({name:userName,avatar:''});
  const dateTimeFormatter = new Intl.DateTimeFormat('zh-CN', {month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
  const time = v => { if (!v) return '—'; const d = new Date(v); return Number.isNaN(d.valueOf()) ? '—' : dateTimeFormatter.format(d); };
  const copyableURL = v => { const candidate=normalizeURLInput(v); try { const u = new URL(candidate); return ['https:','http:'].includes(u.protocol) ? u.href : ''; } catch (_) { return ''; } };
  const safeURL = v => { const href=copyableURL(v); return href ? esc(href) : '#'; };
  const platformLogoFiles = {codeforces:'codeforces.png',atcoder:'atcoder.png',acwing:'acwing.png',luogu:'luogu.png',niuke:'niuke.png',lanqiao:'lanqiao.png',hdu:'hdu.png',matiji:'matiji.png',leetcode:'leetcode.png',poj:'poj.png'};
  const platformLogo = value => {
    const key=platformKey(value);
    const file=knownPlatform(key) && platformLogoFiles[key];
    return file?`<img class="platform-logo" src="/platform-icons/${file}?v=20261030-platform-icons" alt="" loading="eager" decoding="async">`:'';
  };
  const platformMark = value => {
    const key=platformKey(value);
    const logo=platformLogo(key);
    return logo ? `<span class="platform-mark has-logo">${logo}</span>` : icon('tag');
  };
  const uiIcon = {
    edit:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>',
    external:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3h7v7"/><path d="m10 14 11-11"/><path d="M21 14v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h6"/></svg>',
    copy:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
    tag:'<svg class="platform-outline" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 4h8l9 9-8 8-9-9Z"/><circle cx="8.4" cy="8.5" r="1"/></svg>',
    trophy:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4h8v5a4 4 0 0 1-8 0Z"/><path d="M8 6H4v2a4 4 0 0 0 4 4M16 6h4v2a4 4 0 0 1-4 4M12 13v6M8 21h8"/></svg>',
    search:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 5 5"/></svg>',
    arrow:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M14 7l5 5-5 5"/></svg>',
    document:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6Z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>',
    code:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 8-5 4 5 4M16 8l5 4-5 4M14 4l-4 16"/></svg>',
    link:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.2 1.2"/><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.2-1.2"/></svg>',
    clock:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    grid:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>',
    layers:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/></svg>',
    knot:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 8q4-5 8 0t0 8q-4 5-8 0t0-8Z"/><path d="M8 8q5 4 8 8M16 8q-5 4-8 8"/></svg>',
  };
  const icon = name => uiIcon[name] || '';
  function currentSidebarArt(){
    return sidebarArtImages.find(image=>image.id===state.sidebarArt.image)||sidebarArtImages[0];
  }
  let imagePreview=null;
  function renderImagePreview(){
    if(!imagePreview)return;
    const artwork=imagePreview.kind==='art',art=artwork?sidebarArtImages[imagePreview.index]:null;
    const image=$('.image-preview img',modal),status=$('.image-preview-status',modal);
    $('#dialog-title').textContent=artwork?art.label:'头像原图';
    $('#image-preview-caption').textContent=artwork?`${imagePreview.index+1} / ${sidebarArtImages.length} · ${art.label}`:(image?'完整头像':'当前使用默认头像');
    if(image){
      status.textContent='正在加载图片…';
      image.onload=()=>{status.textContent='';};
      image.onerror=()=>{status.textContent='图片加载失败，请关闭后重试。';};
      image.alt=artwork?art.label:'头像原图';
      image.src=artwork?artURL(art.full):avatarSource(state.profile?.avatar);
    }
  }
  function stepImagePreview(step){
    if(imagePreview?.kind!=='art')return;
    imagePreview.index=(imagePreview.index+step+sidebarArtImages.length)%sidebarArtImages.length;
    renderImagePreview();
  }
  function openImagePreview(kind){
    const artwork=kind==='art';state.preview=null;
    imagePreview={kind,index:artwork?sidebarArtImages.findIndex(art=>art.id===currentSidebarArt().id):0};
    const previous=artwork?`<button type="button" class="image-preview-arrow" data-image-preview-step="-1" aria-label="预览上一张插画" title="上一张（←）">${icon('arrow')}</button>`:'';
    const next=artwork?`<button type="button" class="image-preview-arrow" data-image-preview-step="1" aria-label="预览下一张插画" title="下一张（→）">${icon('arrow')}</button>`:'';
    modal.innerHTML=dialogHeader(artwork?'插画预览':'头像原图')+`<div class="image-preview ${artwork?'sidebar-art-preview':'avatar-preview'}"><div class="image-preview-stage${artwork?'':' avatar-preview-stage'}">${previous}<div class="image-preview-canvas">${artwork||avatarSource(state.profile?.avatar)?'<img draggable="false" decoding="async" alt="">':'<div class="profile-avatar avatar-preview-placeholder" role="img" aria-label="默认头像"></div>'}</div>${next}</div><div class="image-preview-footer"><span id="image-preview-caption" aria-live="polite"></span>${artwork?'<span>预览切换不会更改侧栏插画</span>':''}</div><p class="image-preview-status" role="status"></p></div>`;
    if(artwork){
      const stage=$('.image-preview-stage',modal);let start=null;
      stage.addEventListener('pointerdown',event=>{if(event.button===0&&!event.target.closest('button'))start={id:event.pointerId,x:event.clientX,y:event.clientY};});
      stage.addEventListener('pointerup',event=>{
        const origin=start;start=null;if(!origin||origin.id!==event.pointerId)return;
        const dx=event.clientX-origin.x,dy=event.clientY-origin.y;
        if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.25)stepImagePreview(dx<0?1:-1);
      });
      stage.addEventListener('pointercancel',()=>{start=null;});
      stage.addEventListener('pointerleave',()=>{start=null;});
    }
    renderImagePreview();modal.showModal();
  }
  const artURL = file => new URL(file+'?v=20261117-local2210-r7',appAssetBase).href;
  function acceptSidebarArt(preference,revision,read){
    if(revision!==sidebarArtRevision||sidebarArtSaving||read<sidebarArtAppliedRead||!preference)return false;
    sidebarArtAppliedRead=read;state.sidebarArt=preference;sidebarArtKnown=true;sidebarArtPreferenceError='';cacheSidebarArt();renderSidebarArt();return true;
  }
  async function loadSidebarArt(){
    const revision=sidebarArtRevision,read=++sidebarArtReadGeneration;
    try{const result=await api('/api/settings/sidebar-art');acceptSidebarArt(result.sidebar_art,revision,read);
    }catch(error){if(revision!==sidebarArtRevision||read<sidebarArtAppliedRead)return;sidebarArtPreferenceError=error.message;}
    renderSidebarArt();
  }
  function renderSidebarArt(){
    const art=currentSidebarArt(),shell=$('#sidebar-art-shell'),image=$('.sidebar-art img');
    shell.hidden=!sidebarArtKnown||state.sidebarArt.hidden;
    shell.closest('.workspace-sidebar').classList.toggle('sidebar-art-hidden',shell.hidden);
    const notice=$('#sidebar-art-notice');
    notice.hidden=!(sidebarArtPreferenceError||sidebarArtImageError);
    $('#sidebar-art-error').textContent=sidebarArtPreferenceError||sidebarArtImageError;
    if(sidebarArtKnown&&!state.sidebarArt.hidden&&sidebarArtRequested!==art.id){
      sidebarArtRequested=art.id;sidebarArtImageError='';notice.hidden=!sidebarArtPreferenceError;
      const generation=++sidebarArtImageGeneration, pending=new Image();
      $('#sidebar-art-status').textContent=`正在加载${art.label}…`;
      pending.onload=()=>{
        if(generation!==sidebarArtImageGeneration||currentSidebarArt().id!==art.id)return;
        image.replaceWith(pending);pending.alt=art.label;pending.dataset.artImage=art.id;
        $('#sidebar-art-status').textContent=art.label;sidebarArtImageError='';renderSidebarArt();
      };
      pending.onerror=()=>{
        if(generation!==sidebarArtImageGeneration||currentSidebarArt().id!==art.id)return;
        sidebarArtImageError=`${art.label}加载失败，可重试。`;$('#sidebar-art-status').textContent=sidebarArtImageError;renderSidebarArt();
      };
      pending.decoding='async';pending.src=artURL(art.blended);
    }
    const preview=$('[data-open-sidebar-art]');
    preview.title=`放大${art.label}插画`;preview.setAttribute('aria-label',preview.title);
    document.querySelectorAll('[data-sidebar-art-step],#sidebar-art-settings input,#sidebar-art-settings button').forEach(control=>control.disabled=sidebarArtSaving);
    if(!sidebarArtSaving){
      const hidden=$('#sidebar-art-hidden');if(hidden)hidden.checked=state.sidebarArt.hidden;
      const selected=$(`#sidebar-art-settings input[name="image"][value="${art.id}"]`);if(selected)selected.checked=true;
    }
  }
  async function saveSidebarArt(preference){
    if(sidebarArtSaving||state.busy)return;
    sidebarArtRevision++;sidebarArtSaving=true;renderSidebarArt();
    try{
      const result=await api('/api/settings/sidebar-art','PUT',preference);
      state.sidebarArt=result.sidebar_art;sidebarArtKnown=true;sidebarArtPreferenceError='';cacheSidebarArt();
      if(state.settings)state.settings.sidebar_art=result.sidebar_art;
    }catch(error){toast(error.message,true);}
    finally{sidebarArtRevision++;sidebarArtSaving=false;renderSidebarArt();}
  }
  async function stepSidebarArt(step){
    const index=sidebarArtImages.findIndex(image=>image.id===currentSidebarArt().id);
    await saveSidebarArt({...state.sidebarArt,image:sidebarArtImages[(index+step+sidebarArtImages.length)%sidebarArtImages.length].id});
  }
  function platformInputHTML(id,value){
    return `<div class="field platform-field"><div class="platform-field-heading"><label for="${id}">所属平台</label><small id="${id}-help" class="platform-help">可选择当前内置的平台，也可自行输入其他平台。</small></div><div class="platform-picker"><div class="platform-input-line"><input name="platform" id="${id}" required maxlength="100" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}-options" aria-describedby="${id}-help" placeholder="选择或填写平台" value="${esc(platformLabel(value))}"><button type="button" data-toggle-platforms title="选择平台" aria-label="选择平台" aria-controls="${id}-options" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></div><div class="platform-options" id="${id}-options" role="listbox" aria-label="内置平台" hidden></div></div></div>`;
  }
  let openPlatformPicker=null;
  document.addEventListener('click',event=>{
    if(openPlatformPicker&&!openPlatformPicker.picker.contains(event.target))openPlatformPicker.close();
  });
  function bindPlatformPicker(root){
    openPlatformPicker?.close();
    root.querySelectorAll('.platform-picker').forEach(picker=>{
      const input=$('input',picker),list=$('[role="listbox"]',picker),toggle=$('[data-toggle-platforms]',picker);
      let active=-1;
      const close=()=>{list.hidden=true;input.setAttribute('aria-expanded','false');toggle.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');if(openPlatformPicker?.picker===picker)openPlatformPicker=null;};
      const open=(query='')=>{
        if(openPlatformPicker?.picker!==picker)openPlatformPicker?.close();
        const q=query.trim().toLocaleLowerCase();active=-1;
        list.innerHTML=Object.entries(platformIdentities).filter(([key,label])=>!q||`${key} ${label}`.toLocaleLowerCase().includes(q)||platformKey(q)===key).map(([key,label])=>`<div role="option" id="${input.id}-option-${key}" data-platform-value="${esc(label)}" aria-selected="false">${platformMark(key)}<span>${esc(label)}</span></div>`).join('');
        list.hidden=!list.children.length;
        openPlatformPicker=list.hidden?null:{picker,close};
        if(!list.hidden)list.scrollIntoView({block:'nearest'});
        list.scrollTop=0;
        input.setAttribute('aria-expanded',String(!list.hidden));toggle.setAttribute('aria-expanded',String(!list.hidden));input.removeAttribute('aria-activedescendant');
      };
      const choose=choice=>{
        input.focus();input.value=choice.dataset.platformValue;
        input.dispatchEvent(new Event('input',{bubbles:true}));
        input.dispatchEvent(new Event('change',{bubbles:true}));
        clearFieldError(input);close();
      };
      input.addEventListener('focus',()=>open());
      input.addEventListener('click',()=>{if(list.hidden)open();});
      input.addEventListener('input',()=>open(input.value));
      input.addEventListener('keydown',event=>{
        if(event.key==='Escape'){close();event.preventDefault();event.stopPropagation();return;}
        if(event.key==='Enter'&&!list.hidden&&active>=0){event.preventDefault();choose(list.children[active]);return;}
        if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return;
        event.preventDefault();if(list.hidden)open();
        const choices=[...list.children];if(!choices.length)return;
        active=(active+(event.key==='ArrowDown'?1:active<0?0:-1)+choices.length)%choices.length;
        choices.forEach((choice,index)=>choice.setAttribute('aria-selected',String(index===active)));
        input.setAttribute('aria-activedescendant',choices[active].id);choices[active].scrollIntoView({block:'nearest'});
      });
      toggle.addEventListener('click',()=>{if(list.hidden){input.focus();open();}else close();});
      list.addEventListener('mousedown',event=>{if(event.target.closest('[data-platform-value]'))event.preventDefault();});
      list.addEventListener('click',event=>{const choice=event.target.closest('[data-platform-value]');if(choice)choose(choice);});
      // Closing during pointer focusout moves the inline form before mouseup and loses clicks.
      picker.addEventListener('keydown',event=>{if(event.key==='Tab')close();});
    });
  }
  const sectionTitle = (iconName,label) => `<h2><span class="section-icon">${icon(iconName)}</span><span>${esc(label)}</span></h2>`;
  const badge = p => {
    const key=platformKey(p);
    if (['', '无', '无平台', '未指定', '未指定平台'].includes(key)) {
      return `<span class="platform-badge unspecified">${icon('tag')}<span>未指定平台</span></span>`;
    }
    return `<span class="platform-badge ${knownPlatform(key) ? esc(key) : 'custom'}">${platformMark(key)}<span>${esc(platformLabel(p))}</span></span>`;
  };
  const external = (url, label = '原题 ↗') => `<a href="${safeURL(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
  const option = (value,label,selected) => `<option value="${esc(value)}"${String(value)===String(selected)?' selected':''}>${esc(label)}</option>`;
  const problemName = p => {
    const name=String(p?.name || '').trim();
    const number=String(p?.number || '').trim();
    if(!name)return number||'未命名题目';
    if(!number||!name.startsWith(number))return name;
    const suffix=name.slice(number.length);
    const separable=/^[\s.、:：-]/.test(suffix)||/[\]】)]$/.test(number);
    if(!separable)return name;
    return suffix.replace(/^[\s.、:：-]+/,'').trim()||name;
  };
  const problemTitleLink = (title,href) => {
    const unavailable = href === '#' ? ' data-problem-origin-unavailable="true"' : '';
    return `<a class="title-link" href="${href}" target="_blank" rel="noopener noreferrer" title="打开原题"${unavailable}>${title}</a>`;
  };
  const snippetName = p => p.title || '未命名模板';
  const algorithmButton = a => `<button class="title-link" data-open-algorithm="${esc(a.id)}">${esc(a.name)}</button>`;
  const cardColors = ['blue','cyan','green','amber','rose','violet'];
  const cardTone = item => cardColors.includes(item?.card_color)?item.card_color:'blue';
  const algorithmGlyph = a => ({
    blue:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="5" cy="18" r="2"/><circle cx="19" cy="18" r="2"/><path d="M12 7v4M12 11 6 16M12 11l6 5"/></svg>',
    cyan:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7v3M6 10h12M6 10v3M18 10v3"/><path d="m9 4 3-3 3 3-3 3ZM3 16l3-3 3 3-3 3ZM15 16l3-3 3 3-3 3Z"/></svg>',
    green:icon('code'),amber:icon('search'),rose:icon('grid'),violet:icon('layers'),
  })[cardTone(a)];
  const sortedProblems = items => [...items].sort((a,b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
  const sortedAlgorithmProblems = (items,id) => {
    const position=p=>Number(p.algorithm_orders?.[id] ?? p.algorithm_order) || 0;
    return [...items].sort((a,b)=>position(a)-position(b));
  };
  const inContest = (p,id) => contestIds(p).includes(id);
  const contestOrder = (p,id) => p.contest_orders?.[id] ?? p.contest_order ?? 0;
  const sortedContestProblems = (items,id) => [...items].sort((a,b) => contestOrder(a,id) - contestOrder(b,id));
  const sortedGlobalProblems = items => [...items].sort((a,b) => (Number(a.global_order) || 0) - (Number(b.global_order) || 0));
  const sortedContests = items => [...items].sort((a,b) => (Number(a.sort_order)||0)-(Number(b.sort_order)||0)||(b.updated_at||'').localeCompare(a.updated_at||''));
  const sortedAlgorithms = items => [...items].sort((a,b) => (Number(a.sort_order)||0)-(Number(b.sort_order)||0)||(b.updated_at||'').localeCompare(a.updated_at||''));
  function problemPlatformOptions() {
    const entries = Object.entries(platformIdentities), seen = new Set(Object.keys(platformIdentities));
    state.problems.forEach(problem => {
      const value = String(problem.platform || '').trim();
      const key = platformKey(value);
      if (value && !seen.has(key)) { seen.add(key); entries.push([key, value]); }
    });
    return entries;
  }
  function contestPlatformOptions() {
    const entries = Object.entries(platformIdentities), seen = new Set(Object.keys(platformIdentities));
    state.contests.forEach(contest => {
      const value = String(contest.platform || '').trim();
      const key = platformKey(value);
      if (value && !seen.has(key)) { seen.add(key); entries.push([key, value]); }
    });
    return entries;
  }
  const editorShortcutHints = () => `<label class="code-lock-toggle" title="锁定后仍可选择、复制和试跑"><input type="checkbox" role="switch" id="code-lock-toggle" aria-label="锁定代码"><span class="code-lock-track" aria-hidden="true"></span><span id="code-lock-label">锁定代码</span></label><button type="button" class="btn small icon-button" data-select-code title="全选代码" aria-label="全选代码">${icon('document')}</button>`;

  function applyEditorLock(){
    const area=$('#code-input');if(!area||!state.editor)return;
    const locked=state.editor.entity?.code_locked===true;
    area.readOnly=locked;
    area.closest('.code-editor').classList.toggle('is-code-locked',locked);
    const toggle=$('#code-lock-toggle'),label=$('#code-lock-label'),language=$('#editor-language');
    if(toggle)toggle.checked=locked;
    if(label)label.textContent=locked?'代码已锁定':'锁定代码';
    if(language)language.disabled=locked||state.busy;
    for(const button of document.querySelectorAll('[data-edit-solution]'))button.disabled=locked;
  }
  async function changeEditorLock(locked){
    let editor=state.editor;if(!editor)return;
    if(state.busy){applyEditorLock();return;}
    if(locked&&editor.entity.id&&isDirty()){
      const saved=await saveCurrentEditor();
      if(!saved){applyEditorLock();updateSaveState();return;}
      editor=state.editor;
      if(!editor)return;
    }
    const toggle=$('#code-lock-toggle');
    if(editor.entity.id){
      state.busy=true;toggle.disabled=true;toggle.checked=locked;
      $('#code-input').readOnly=true;
      $('#editor-language').disabled=true;
      try{
        const kind=editor.kind==='snippet'?'snippet':'problem';
        const resource=kind==='snippet'?'algorithm-snippets':'problems';
        const saved=await api(`/api/${resource}/${encodeURIComponent(editor.entity.id)}/code-lock`,'PUT',{version:editor.entity.version,code_locked:locked});
        if(state.editor===editor){
          editor.entity={...editor.entity,version:saved[kind].version,code_locked:saved[kind].code_locked};
          const initial=JSON.parse(editor.initial);initial.code_locked=saved[kind].code_locked;editor.initial=JSON.stringify(initial);
        }
      }catch(error){toast(error.message,true);}
      finally{state.busy=false;toggle.disabled=false;}
    }else{
      editor.entity.code_locked=locked;
      if(editor.entity.standalone){
        try{localStorage.setItem(editor.lockKey,String(locked));}
        catch(_){toast('无法保存锁定状态，当前页面仍可锁定代码。',true);}
      }
    }
    applyEditorLock();updateSaveState();
  }
  function selectEditorCode(){
    const area=$('#code-input');if(!area)return;
    area.focus();area.select();scheduleSelectionUpdate();updateCursor();
  }

  async function api(path, method='GET', payload, headers={}) {
    const config = {method, headers: {'Accept':'application/json',...headers}, cache:'no-store'};
    const writes=method!=='GET'&&path!=='/api/problems/import/preview';
    if (method !== 'GET') { if(writes&&path!=='/api/settings/sidebar-art')stateGeneration++; config.headers['X-CSRF-Token'] = csrf; config.headers['Content-Type'] = 'application/json'; config.body = JSON.stringify(payload || {}); }
    let response;
    try { response = await fetch(path, config); } catch (_) { throw new Error('无法连接本地服务。请确认启动窗口仍在运行，然后重试。'); } finally { if(writes&&path!=='/api/settings/sidebar-art')stateGeneration++; }
    let data;
    try { data = await response.json(); } catch (_) { throw new Error('本地服务返回了无法读取的内容，请重新打开程序。'); }
    if (!response.ok) { const e = new Error(data.error || '操作未完成，请重试。'); Object.assign(e, data); e.status = response.status; throw e; }
    if(writes)notifyOtherWindows();
    return data;
  }
  let stateSnapshot=null;
  async function fetchState(base){
    const path='/api/state';
    if(!localStudy)return api(path);
    const data=await api(path,'GET',undefined,{'X-AlgoArchive-State':base?.revision||'initial'});
    if(!data.delta)return data;
    if(!base||data.base!==base.revision)return api(path);
    const next={...base,...data.delta,revision:data.revision};
    if(data.problem_segments){
      next.problems=[];
      for(const segment of data.problem_segments){
        if(!Array.isArray(segment)){next.problems.push(segment);continue;}
        const [start,count]=segment;
        if(!Number.isInteger(start)||!Number.isInteger(count)||start<0||count<1||start+count>base.problems.length)return api(path);
        for(let i=start;i<start+count;i++)next.problems.push(base.problems[i]);
      }
    }
    return next;
  }
  async function loadState() {
    const generation=++stateGeneration,artRevision=sidebarArtRevision,artRead=++sidebarArtReadGeneration;
    let data;
    try{data=await fetchState(stateSnapshot);}catch(error){if(generation!==stateGeneration)return false;throw error;}
    if(generation!==stateGeneration)return false;
    // Keep the transport snapshot independent of optimistic local edits.
    stateSnapshot=data.revision?data:null;
    state.contests=(data.contests||[]).map(c=>({...c}));
    state.problems=(data.problems||[]).slice();
    state.algorithms=(data.algorithms||[]).map(a=>({...a}));
    state.stats=data.stats?{...data.stats}:null;
    state.algorithmSearchText=null;
    if(localStudy)window.problemDraftRecovery?.reconcile(data.problems);
    state.copyNumbers=problemCopyNumbers(state.problems);
    state.contestTitles=new Map(state.contests.map(c=>[c.id,c.title]));
    state.contestPlatforms=new Map(state.contests.map(contest=>[contest.id,platformKey(contest.platform)]));
    state.contestHues=contestColors(state.contestPlatforms.values());
    state.algorithmsById=new Map(state.algorithms.map(a=>[a.id,a]));
    state.platformProblemOrders={...data.platform_problem_orders};
    state.problemOrderVersion=Number(data.problem_order_version)||1;
    state.contestOrderVersion=Number(data.contest_order_version)||1;
    state.algorithmOrderVersion=Number(data.algorithm_order_version)||1;
    state.profile=data.profile||{name:'',avatar:''};renderProfile(state.profile);renderCounts();
    acceptSidebarArt(data.sidebar_art,artRevision,artRead);
    return true;
  }
  function renderCounts(){
    $('#nav-contests').textContent=state.contests.length;$('#nav-problems').textContent=state.problems.length;$('#nav-algorithms').textContent=state.algorithms.length;
  }
  function contestIds(p){return Array.isArray(p.contest_ids) ? p.contest_ids : p.contest_id ? [p.contest_id] : [];}
  function problemCopyNumbers(problems){
    const matches=new Map(), keysByProblem=new Map(), numbers=new Map();
    for(const problem of problems){
      const keys=[];
      const name=problem.name?.trim().toLowerCase();
      const url=problem.normalized_url || problem.url;
      if(name)keys.push('name:'+name);
      if(url)keys.push('url:'+url);
      keysByProblem.set(problem,keys);
      for(const key of keys){
        if(!matches.has(key))matches.set(key,[]);
        matches.get(key).push(problem);
      }
    }
    // A title and a URL can connect separate pairs. Consume each bucket once.
    for(const problem of problems){
      if(!keysByProblem.has(problem))continue;
      const group=[],pending=[problem];
      while(pending.length){
        const item=pending.pop(),keys=keysByProblem.get(item);
        if(!keys)continue;
        keysByProblem.delete(item);
        group.push(item);
        for(const key of keys){
          const bucket=matches.get(key);
          if(!bucket)continue;
          for(const other of bucket)pending.push(other);
          matches.delete(key);
        }
      }
      if(group.length===1 && !(problem.copy_number>1))continue;
      group.sort((a,b)=>String(a.created_at||'').localeCompare(String(b.created_at||'')) ||
        (a.copy_number||1)-(b.copy_number||1) || a.id.localeCompare(b.id));
      const used=new Set();
      let next=1;
      for(const item of group){
        const stored=Number(item.copy_number)||1;
        const number=used.has(stored)?next:stored;
        numbers.set(item.id,number);
        used.add(number);
        while(used.has(next))next++;
      }
    }
    return numbers;
  }
  function mergeSavedProblem(problem){
    state.algorithmSearchText=null;
    const index=state.problems.findIndex(p=>p.id===problem.id);
    const previous=index<0?null:state.problems[index];
    if(index<0)state.problems.push(problem);else state.problems[index]=problem;
    if(!previous || previous.name!==problem.name || previous.url!==problem.url || previous.copy_number!==problem.copy_number)
      state.copyNumbers=problemCopyNumbers(state.problems);
    if(state.stats){
      const adjust=(item,delta)=>{const key=platformKey(item?.platform),field=key+'_count';if(Object.hasOwn(state.stats,field))state.stats[field]=Math.max(0,(Number(state.stats[field])||0)+delta);};
      if(previous)adjust(previous,-1);
      adjust(problem,1);
      state.stats.problem_count=state.problems.length;
    }
    const contestCounts=new Map(),algorithmCounts=new Map();
    for(const item of state.problems){
      for(const id of contestIds(item))contestCounts.set(id,(contestCounts.get(id)||0)+1);
      for(const id of problemAlgorithmIds(item))algorithmCounts.set(id,(algorithmCounts.get(id)||0)+1);
    }
    state.contests.forEach(c=>c.problem_count=contestCounts.get(c.id)||0);
    state.algorithms.forEach(a=>a.problem_count=algorithmCounts.get(a.id)||0);
    renderCounts();
  }
  function problemAlgorithmIds(p){
    return Array.isArray(p.algorithm_ids)?[...new Set(p.algorithm_ids.filter(Boolean))]:(p.algorithm_id?[p.algorithm_id]:[]);
  }
  function showSyncError(message){$('#sync-notice').hidden=false;$('#sync-error').textContent=message;}
  async function retryStateSync(){
    try{if(!await loadState())return;if(!state.editor&&!await renderRoute(state.route,false))return;$('#sync-notice').hidden=true;toast('列表已更新。');}
    catch(error){showSyncError('已保存的数据仍保留；列表刷新失败：'+error.message);}
  }
  const syncChannel=typeof BroadcastChannel==='function'?new BroadcastChannel('algoarchive.data.v1'):null;
  function notifyOtherWindows(){syncChannel?.postMessage('changed');}
  let externalRefreshTimer;
  async function refreshCurrentView(){
    const route=state.route,seq=renderNumber;
    if(!await loadState()||route!==state.route||seq!==renderNumber||state.editor)return;
    // Snapshot after the read: typing and scrolling can continue while it is pending.
    const filter={...state.filter},values=new Map();
    for(const element of main.querySelectorAll('[id^="filter-"],#contest-search,#contest-platform,#algorithm-search,#algorithm-category'))values.set(element.id,element.value);
    const active=document.activeElement;
    const focus=main.contains(active)&&active.id?{id:active.id,start:active.selectionStart,end:active.selectionEnd,direction:active.selectionDirection}:null;
    const x=window.scrollX,y=window.scrollY;
    if(!await renderRoute(route,false)||route!==state.route||renderNumber!==seq+1)return;
    state.filter=filter;
    for(const [id,value] of values){const element=document.getElementById(id);if(element){
      // Keep a selected filter even when its last matching record was removed.
      if(element.tagName==='SELECT'&&value&&!Array.from(element.options).some(o=>o.value===value))element.add(new Option(value,value));
      element.value=value;
    }}
    if($('#problem-table'))updateTable();
    if($('#contest-list'))updateContests();
    if($('#algorithm-list'))updateAlgorithms();
    if(focus){const element=document.getElementById(focus.id);if(element){element.focus({preventScroll:true});if(focus.start!=null&&typeof element.setSelectionRange==='function')element.setSelectionRange(focus.start,focus.end,focus.direction);}}
    window.scrollTo(x,y);
  }
  if(syncChannel)syncChannel.onmessage=()=>{
    clearTimeout(externalRefreshTimer);externalRefreshTimer=setTimeout(async()=>{
      if(state.busy){syncChannel.onmessage();return;}
      try{await refreshCurrentView();}
      catch(error){showSyncError('其他窗口已修改数据，刷新失败：'+error.message);}
    },100);
  };
  function toast(message, error=false) {
    const el = document.createElement('div'); el.className = `toast${error?' error':''}`; el.textContent = message;
    $('#toast-area').append(el); setTimeout(() => el.remove(), 4300);
  }
  function readEditorForm() {
    if (!state.editor) return null;
    if (state.editor.kind === 'snippet') return readSnippetForm();
    if (state.editor.entity?.standalone) return readPlaygroundForm();
    return readProblemForm();
  }
  function cphTestsDirty() {
    return state.editor?.kind==='problem' && state.editor.initialTests!==JSON.stringify(state.editor.tests||[]);
  }
  function isDirty() {
    const current=readEditorForm();
    const timeDirty=state.editor?.entity?.standalone&&Number($('#cph-time-limit')?.value||3000)!==Number(state.editor.initialTimeLimit||3000);
    return !!state.editor&&((!!current&&state.editor.initial!==JSON.stringify(current))||cphTestsDirty()||timeDirty);
  }
  function allowLeave() { return !isDirty() || window.confirm('当前有尚未保存的修改。确定放弃修改并离开吗？'); }
  const isProblemRoute=route=>route==='problem'||route.startsWith('problem/')||route.startsWith('new-problem');
  const isProblemListRoute=route=>route==='home'||route==='problems'||route.startsWith('platform/')||route.startsWith('contest/')||route.startsWith('algorithm/');
  function captureProblemReturnContext(problemId='',trigger=document.activeElement){
    if(!isProblemListRoute(state.route))return null;
    const row=trigger?.closest?.('.problem-row-preview'), focusWasQueue=!!trigger?.closest?.('#study-queue-items');
    const list=focusWasQueue?$('#study-queue-items'):row?.closest('tbody');
    const listIds=!focusWasQueue&&virtualTable()?[...virtualTable().positions.keys()]:list?[...list.querySelectorAll('[data-open-problem]')].map(button=>button.dataset.openProblem):[];
    const studyContest=$('#study-contest')?.value||'';
    return {route:state.route,filter:{...state.filter},scrollX:window.scrollX,scrollY:window.scrollY,
      focusWasQueue,listIds,studyContest,problemId,wasPending:state.problems.some(problem=>problem.id===problemId&&studyStatus(problem)==='todo')};
  }
  function applyProblemFilterSnapshot(filter){
    state.filter={...filter};
    for(const key of ['q','platform','contest','language','status']){
      const element=$(`#filter-${key==='q'?'query':key}`);if(!element)continue;
      const value=state.filter[key]||'';
      if(element.tagName==='SELECT'&&value&&!Array.from(element.options).some(option=>option.value===value))element.add(new Option(value,value));
      element.value=value;
    }
    if($('#problem-table'))updateTable();
  }
  function restoreProblemReturnContext(context,editor){
    if(!context||state.route!==context.route)return;
    if($('#problem-table'))applyProblemFilterSnapshot(context.filter);
    if(context.route==='home'&&$('#study-contest')){$('#study-contest').value=context.studyContest||'';updateStudyQueue();}
    const controls=[...main.querySelectorAll(context.focusWasQueue?'#study-queue-items [data-open-problem]':'.problem-row-preview [data-open-problem]')];
    const visible=new Map(controls.map(button=>[button.dataset.openProblem,button]));
    const virtual=!context.focusWasQueue&&virtualTable();
    const ids=virtual?.positions||visible;
    let targetId=context.problemId||editor?.entity?.id;
    if(context.wasPending&&studyStatus(editor?.entity||{})==='done'){
      const pending=new Set(state.problems.filter(p=>studyStatus(p)==='todo'&&ids.has(p.id)).map(p=>p.id));
      const idx=context.listIds.indexOf(context.problemId);
      const ordered=[...context.listIds.slice(idx+1),...context.listIds.slice(0,idx),...ids.keys()];
      const next=ordered.find(id=>pending.has(id));if(next)targetId=next;
    }
    requestAnimationFrame(()=>{
      if(state.route!==context.route)return;
      window.scrollTo(context.scrollX||0,context.scrollY||0);
      const target=(virtual?virtual.control(targetId,'[data-open-problem]'):visible.get(targetId))||(context.focusWasQueue?$('#study-contest'):$('#filter-query')||main.querySelector('[data-new-problem]'));
      if(!target?.isConnected)return;
      target.focus({preventScroll:true});
      if(target.dataset.openProblem){const box=target.getBoundingClientRect();if(box.bottom<=0||box.top>=innerHeight)target.scrollIntoView({block:'nearest'});}
    });
  }
  function editorReturnFallback(editor){
    const problem=editor?.entity||{};
    return problem.contest_id?`contest/${problem.contest_id}`:problem.algorithm_id?`algorithm/${problem.algorithm_id}`:'problems';
  }
  async function returnFromProblemEditor(){
    if(state.busy||state.editor?.kind!=='problem')return;
    if(!allowLeave())return;
    const editor=state.editor, context=editor.returnContext;
    if(!context){await go(editorReturnFallback(editor),{force:true});return;}
    approvedProblemReturn=true;
    history.back();
  }
  async function go(route, {force=false,trigger=document.activeElement,practice=null}={}) {
    if (state.busy) { toast('正在保存，请稍候。'); return; }
    if (!force && route === state.route) return;
    if (!force && !allowLeave()) return;
    const origin=isProblemRoute(route)?captureProblemReturnContext(route.startsWith('problem/')?route.slice('problem/'.length):'',trigger):null;
    state.editor = null; state.route = route; navigating = true;
    if(isProblemRoute(route))history.pushState({problemEditorEntry:true,problemListOrigin:origin},'', '#'+route);
    else location.hash = route;
    setTimeout(() => { navigating = false; }, 0); await renderRoute(route,true,practice);
  }
  function pageHeader(title, desc, actions='', eyebrow='我的算法档案',titleTools='') {
    return `<header class="page-header"><div><div class="eyebrow">${esc(eyebrow)}</div>${titleTools?`<div class="platform-heading"><h1>${esc(title)}</h1>${titleTools}</div>`:`<h1>${esc(title)}</h1>`}<p>${esc(desc)}</p></div><div class="header-actions">${actions}</div></header>`;
  }
  function addProblemButton(contest='', platform='', algorithm='') { return `<button class="btn primary" data-new-problem="${esc(contest)}" data-platform="${esc(platform)}" data-new-algorithm="${esc(algorithm)}"><span class="plus">+</span> 添加题目</button>`; }
  function addContestButton(platform='') { return `<button class="btn" data-new-contest="${esc(platform)}"><span class="plus">+</span> 新建比赛</button>`; }
  function addAlgorithmButton() { return `<button class="btn" data-new-algorithm><span class="plus">+</span> 新建算法</button>`; }
  function empty(title, desc, button='', compact=false) { return `<div class="empty${compact?' compact':''}"><div class="empty-symbol">${icon('knot')}</div><h3>${esc(title)}</h3><p>${esc(desc)}</p>${button}</div>`; }
  function problemTableActions(p,href) {
    const link=href!=='#',unavailable=link?'':' data-problem-origin-unavailable="true"';
    return `<button type="button" class="text-link action-edit" data-open-problem="${esc(p.id)}">${icon('edit')}<span>编辑</span></button><a class="text-link action-origin" href="${href}" target="_blank" rel="noopener noreferrer"${unavailable}>${icon('external')}<span>原题</span></a>${link?`<button type="button" class="text-link action-copy" data-copy-problem-link="${esc(p.id)}">${icon('copy')}<span>复制链接</span></button>`:''}`;
  }
  const missingPlatforms=new Set(['','无','无平台','未指定','未指定平台']);
  function contestColors(platforms){
    const colors=new Map(Object.entries({codeforces:28, atcoder:220, acwing:151, luogu:268, niuke:83,
      lanqiao:195, hdu:238, matiji:8, leetcode:47, poj:325}));
    const used=new Set(colors.values());
    for(const platform of [...new Set(platforms)].sort()){
      if(colors.has(platform) || missingPlatforms.has(platform))continue;
      let hash=0;
      for(const ch of platform)hash=(Math.imul(hash,31)+ch.codePointAt(0))>>>0;
      let hue=(hash%36000)/100;
      while(used.has(hue))hue+=0.01;
      colors.set(platform,hue);
      used.add(hue);
    }
    return colors;
  }
  function contestRelation(p, contextId) {
    const id=contextId || p.contest_id;
    if(!id)return `<span class="relation-badge contest-neutral is-empty">${icon('trophy')}<span>未关联比赛</span></span>`;
    const platform=state.contestPlatforms.get(id) || '';
    const hue=state.contestHues.get(platform);
    const color=hue === undefined ? '' : ` style="--contest-hue:${hue}"`;
    const title=state.contestTitles.get(id)||p.contest_title||'查看比赛';
    return `<button class="relation-badge contest-relation${hue === undefined ? '' : ' contest-colored'}"${color} data-open-contest="${esc(id)}" title="${esc(title)}">${icon('trophy')}<span>${esc(title)}</span></button>`;
  }
  function algorithmRelation(p) {
    const ids=problemAlgorithmIds(p);
    if(!ids.length)return '<span class="relation-badge algorithm-relation is-empty"><span class="relation-dot"></span><span>未关联算法</span></span>';
    const buttons=ids.map(id=>{
      const algorithm=state.algorithmsById.get(id),title=algorithm?.name||p.algorithm_name||'查看算法';
      return `<button class="relation-badge algorithm-relation relation-${cardTone(algorithm)}" data-open-algorithm="${esc(id)}" title="${esc(title)}">${icon('search')}<span>${esc(title)}</span></button>`;
    }).join('');
    return ids.length>1?`<div class="problem-algorithm-tags">${buttons}</div>`:buttons;
  }
  function copyBadge(p){
    const n=state.copyNumbers?.get(p.id);
    if(!n)return '';
    const label=n===1?'最初的记录':`第 ${n} 份记录`;
    return `<small class="copy-number" title="${label}" aria-label="${label}">${n}</small>`;
  }
  function problemRow(p,index,contestId){
      const title=esc(problemName(p)), href=safeURL(p.url), platformBadge=badge(p.platform);
      return `<tr class="problem-row-preview" data-problem-preview="${esc(p.id)}" tabindex="0" title="点击空白处查看代码" aria-label="查看第 ${index + 1} 项「${title}」的代码"><td><div class="problem-title"><span class="problem-order">${index + 1}</span>${problemTitleLink(title,href)}${copyBadge(p)}</div><div class="compact-platform">${platformBadge}</div>${localStudy?studyBadge(p):''}</td>
        <td class="problem-col-platform">${platformBadge}</td>
        <td class="contest-cell problem-col-secondary">${contestRelation(p,contestId)}</td>
        <td class="contest-cell problem-col-secondary">${algorithmRelation(p)}</td>
        <td class="problem-col-secondary"><span class="lang-badge">${esc(languages[p.language] || p.language)}</span></td>
        <td class="date-cell problem-col-secondary">${time(p.updated_at)}</td>
        <td><div class="table-actions">${problemTableActions(p,href)}</div></td></tr>`;
  }
  function problemTable(items, filtered=false, contestId=null) {
    if (!items.length) return empty(filtered?'没有找到匹配的题目':'还没有题目',filtered?'试着调整关键词或筛选条件。':'保存第一份解答，从这里开始积累。',filtered?'':addProblemButton(state.context.contest || '',state.context.platform || '',state.context.algorithm || ''));
    return `<div class="table-wrap"><table class="problem-table"><thead><tr><th>序号与题目</th><th class="problem-col-platform">平台</th><th class="problem-col-secondary">所属比赛</th><th class="problem-col-secondary">所属算法</th><th class="problem-col-secondary">语言</th><th class="problem-col-secondary">最近修改</th><th>操作</th></tr></thead><tbody>${items.map((p,index)=>problemRow(p,index,contestId)).join('')}</tbody></table></div>`;
  }
  function cardDragHandle(kind,id,label){
    const enabled=(kind==='contest'&&state.route==='contests')||(kind==='algorithm'&&state.route==='algorithms');
    if(!enabled)return '';
    return `<span class="card-drag-handle" draggable="false" data-drag-order="${esc(kind)}" data-order-id="${esc(id)}" role="button" tabindex="0" title="拖动调整顺序" aria-label="拖动调整「${esc(label)}」的顺序">⠿</span>`;
  }
  function contestCards(items) {
    if (!items.length) return empty('还没有比赛','新建一场比赛，把每一道题目的思路都收好。',addContestButton(state.context.platform || ''));
    return `<div class="contest-grid">${items.map(c => `<article class="contest-card card-tone-${cardTone(c)}" data-order-card="contest" data-order-id="${esc(c.id)}" data-open-contest="${esc(c.id)}" role="link" tabindex="0" aria-label="打开比赛：${esc(c.title)}"><div class="contest-card-top">${cardDragHandle('contest',c.id,c.title)}${badge(c.platform)}<span class="card-top-icon">${icon('grid')}</span></div><h3><button class="title-link" data-open-contest="${esc(c.id)}">${esc(c.title)}</button></h3><p class="contest-meta">${icon('clock')}<span>最近修改 ${time(c.updated_at)}</span></p><div class="contest-card-bottom"><span>${icon('document')}${c.problem_count ?? state.problems.filter(p=>inContest(p,c.id)).length} 道题目</span><button class="card-open" data-open-contest="${esc(c.id)}">进入比赛 ${icon('arrow')}</button></div></article>`).join('')}</div>`;
  }
  function algorithmCards(items) {
    if (!items.length) return empty('还没有算法模板','新建一个算法，在内部整理题目、代码和参考链接。',addAlgorithmButton());
    return `<div class="algorithm-grid">${items.map(a => `<article class="algorithm-card card-tone-${cardTone(a)}" data-order-card="algorithm" data-order-id="${esc(a.id)}" data-open-algorithm="${esc(a.id)}" role="link" tabindex="0" aria-label="打开算法：${esc(a.name)}"><div class="algorithm-card-top">${cardDragHandle('algorithm',a.id,a.name)}<span class="algorithm-glyph" aria-hidden="true">${algorithmGlyph(a)}</span><span class="algorithm-category">${esc(a.category || '未分类')}</span><span class="card-top-icon">{ }</span></div><h3>${algorithmButton(a)}</h3><p class="algorithm-description">${esc(a.description || '暂无说明')}</p><div class="algorithm-card-bottom"><span class="card-metrics"><span>${icon('document')}${a.problem_count || 0} 道题目</span><span>${icon('code')}${a.snippets.length} 份代码</span><span>${icon('link')}${a.links.length} 个链接</span></span><button class="card-open" data-open-algorithm="${esc(a.id)}">查看算法 ${icon('arrow')}</button></div></article>`).join('')}</div>`;
  }
  function studyBadge(p){
    const status=studyStatus(p);
    return `<span class="study-badge study-${status}">${studyLabels[status]}</span>`;
  }
  function studyQueue(){
    const selected=state.studyContest||'';
    const contests=sortedContests(state.contests);
    return `<section class="home-section study-queue" aria-labelledby="study-queue-title"><div class="section-head"><h2 id="study-queue-title">待补题清单</h2><label class="study-queue-filter">比赛筛选<select id="study-contest">${option('','全部比赛',selected)}${option('none','未关联比赛',selected)}${contests.map(c=>option(c.id,c.title,selected)).join('')}</select></label></div><div class="panel" id="study-queue-items"></div></section>`;
  }
  function updateStudyQueue(){
    const contest=$('#study-contest').value;
    const rows=sortedProblems(state.problems.filter(p=>studyStatus(p)==='todo'&&(!contest||(contest==='none'?!p.contest_id:inContest(p,contest)))));
    const list=$('#study-queue-items');
    if(!rows.length){list.innerHTML=`<p class="study-queue-empty">${contest?'该筛选下暂无待补题。':'暂无待补题。编辑题目时选择「待补」，就能在这里继续。'}</p>`;return;}
    list.innerHTML=`<p class="study-queue-count">共 ${rows.length} 道 · 最近修改优先</p><ul aria-label="待补题目">${rows.map(p=>`<li><button type="button" class="text-link" data-open-problem="${esc(p.id)}">${esc(problemName(p))}</button><span>${esc(p.contest_title||'未关联比赛')}</span></li>`).join('')}</ul>`;
  }
  function home() {
    const platformKeys=['codeforces','atcoder','acwing','luogu','niuke'];
    const platformCounts=state.stats
      ? Object.fromEntries(platformKeys.map(key=>[key,Number(state.stats[key+'_count'])||0]))
      : state.problems.reduce((counts,problem)=>{const key=platformKey(problem.platform);if(Object.hasOwn(counts,key))counts[key]++;return counts;},Object.fromEntries(platformKeys.map(key=>[key,0])));
    const platformContestCount=key=>state.contests.filter(c=>platformKey(c.platform)===key).length;
    const cf=platformCounts.codeforces,ac=platformCounts.atcoder,aw=platformCounts.acwing,lg=platformCounts.luogu,nc=platformCounts.niuke;
    main.innerHTML = pageHeader('算法档案',localStudy?'在本地整理比赛、题目与算法模板，让积累清晰可见。':'在线演示使用示例数据，改动只保存在当前页面，刷新后重置。下载本地版可持久保存。',addContestButton()+addProblemButton()+addAlgorithmButton(),'WORKSPACE / 本地工作空间') +
      `<section class="stats-grid" aria-label="题库统计"><article class="stat-card"><div class="stat-label">完整比赛</div><span class="stat-mark">▦</span><div class="stat-value">${state.contests.length}</div><div class="stat-note">已保存的完整比赛</div></article><article class="stat-card"><div class="stat-label">全部题目</div><span class="stat-mark blue">≡</span><div class="stat-value">${state.problems.length}</div><div class="stat-note">统一题库，实时同步</div></article><article class="stat-card"><div class="stat-label">Codeforces</div><span class="stat-mark platform-stat-mark">${platformLogo('codeforces')}</span><div class="stat-value">${cf}</div><div class="stat-note">${platformContestCount('codeforces')} 场比赛 · ${cf} 道题目</div></article><article class="stat-card"><div class="stat-label">AtCoder</div><span class="stat-mark platform-stat-mark">${platformLogo('atcoder')}</span><div class="stat-value">${ac}</div><div class="stat-note">${platformContestCount('atcoder')} 场比赛 · ${ac} 道题目</div></article><article class="stat-card"><div class="stat-label">AcWing</div><span class="stat-mark platform-stat-mark">${platformLogo('acwing')}</span><div class="stat-value">${aw}</div><div class="stat-note">${platformContestCount('acwing')} 场比赛 · ${aw} 道题目</div></article><article class="stat-card"><div class="stat-label">洛谷</div><span class="stat-mark platform-stat-mark">${platformLogo('luogu')}</span><div class="stat-value">${lg}</div><div class="stat-note">${platformContestCount('luogu')} 场比赛 · ${lg} 道题目</div></article><article class="stat-card"><div class="stat-label">牛客</div><span class="stat-mark platform-stat-mark">${platformLogo('niuke')}</span><div class="stat-value">${nc}</div><div class="stat-note">${platformContestCount('niuke')} 场比赛 · ${nc} 道题目</div></article></section>` +
      (state.problems.length?'':`<section class="home-intro"><span class="home-intro-icon" aria-hidden="true">{ }</span><div class="intro-copy"><h2>一份代码，多种整理方式。</h2><p>比赛中的题目会自动收录到全部题目；从任意入口修改，始终保存同一份解答。</p></div><button class="btn" data-nav="problems">打开全部题目 <span aria-hidden="true">→</span></button></section>`) +
      `<aside class="external-judge" aria-label="第三方在线评测服务"><a href="https://vjudge.net/" target="_blank" rel="noopener noreferrer">Virtual Judge ↗</a><span>第三方网站，与 AlgoArchive 无隶属、合作或授权关系。登录、查题与提交均由你在该站完成。</span></aside>`+
      (localStudy?studyQueue():'')+
      `<section class="home-section recent-section"><div class="section-head">${sectionTitle('document','最近编辑')}<a href="#problems" data-nav="problems">查看全部 →</a></div><div class="panel">${problemTable(sortedProblems(state.problems).slice(0,6))}</div></section>`+
      `<section class="home-section algorithm-home-section"><div class="section-head">${sectionTitle('layers','最近的算法模板')}<a href="#algorithms" data-nav="algorithms">管理算法 →</a></div>${algorithmCards(sortedAlgorithms(state.algorithms).slice(0,3))}</section>`+
      `<section class="home-section contest-home-section"><div class="section-head">${sectionTitle('trophy','最近的比赛')}<a href="#contests" data-nav="contests">管理比赛 →</a></div>${contestCards(sortedContests(state.contests).slice(0,3))}</section>`;
    if(localStudy)updateStudyQueue();
  }
  function filtersHTML() {
    const f=state.filter, ctx=state.context;
    return `<div class="filters"><label class="search-field"><span aria-hidden="true">${icon('search')}</span><input id="filter-query" aria-label="搜索题目" placeholder="搜索题目、编号或比赛…" value="${esc(f.q)}"></label>${ctx.platform?'':`<select id="filter-platform" aria-label="平台筛选">${option('','全部平台',f.platform)}${problemPlatformOptions().map(([k,v])=>option(k,v,f.platform)).join('')}</select>`}${ctx.contest?'':`<select id="filter-contest" aria-label="比赛筛选">${option('','全部比赛',f.contest)}${option('none','未关联比赛',f.contest)}${state.contests.map(c=>option(c.id,c.title,f.contest)).join('')}</select>`}<select id="filter-language" aria-label="代码语言筛选">${option('','全部语言',f.language)}${Object.entries(languages).map(([k,v])=>option(k,v,f.language)).join('')}</select>${localStudy?`<select id="filter-status" aria-label="补题状态筛选">${option('','全部状态',f.status)}${Object.entries(studyLabels).map(([k,v])=>option(k,v,f.status)).join('')}</select>`:''}</div>`;
  }
  function filteredProblems() {
    const f=state.filter, ctx=state.context, q=f.q.trim().toLocaleLowerCase();
    const items=state.problems.filter(p=>(!ctx.platform||platformKey(p.platform)===platformKey(ctx.platform))&&(!ctx.contest||inContest(p,ctx.contest))&&(!ctx.algorithm||problemAlgorithmIds(p).includes(ctx.algorithm))&&(!f.status||studyStatus(p)===f.status)&&(!f.platform||platformKey(p.platform)===platformKey(f.platform))&&(!f.language||p.language===f.language)&&(!f.contest||(f.contest==='none'?!p.contest_id:inContest(p,f.contest)))&&(!q||[p.number,p.name,p.url,p.contest_title,...problemAlgorithmIds(p).map(id=>state.algorithmsById.get(id)?.name),platformLabel(p.platform)].join(' ').toLocaleLowerCase().includes(q)));
    if(ctx.algorithm)return sortedAlgorithmProblems(items,ctx.algorithm);
    if(ctx.contest)return sortedContestProblems(items,ctx.contest);
    if(state.route==='problems'&&!ctx.platform)return sortedGlobalProblems(items);
    if(ctx.platform)return sortedPlatformProblems(items,ctx.platform);
    return sortedProblems(items);
  }
  function tableArea() { return `<section class="panel">${filtersHTML()}<div id="problem-table"></div><div class="table-footer" id="problem-count"></div></section>`; }
  const renderedTables=new WeakMap();
  const virtualLimit=1000;
  function virtualTable(){
    return renderedTables.get($('#problem-table'))?.virtual;
  }
  let tableFrame=0;
  function queueTableWindow(){
    if(tableFrame||!virtualTable())return;
    tableFrame=requestAnimationFrame(()=>{tableFrame=0;virtualTable()?.render();});
  }
  window.addEventListener('scroll',queueTableWindow,{passive:true});
  window.addEventListener('resize',queueTableWindow);

  // Keep native document scrolling. Measure wrapped rows, estimating only unseen ones.
  function createTableWindow(table,rows,draggable,filtered){
    const body=table.querySelector('tbody'), count=rows.length;
    body.closest('table').setAttribute('aria-rowcount',count+1);
    const heights=new Float64Array(count), offsets=new Float64Array(count+1);
    const nodes=new Map(), positions=new Map(rows.map((p,i)=>[p.id,i]));
    const scratch=document.createElement('tbody');
    body.replaceChildren();
    let width=0, lastRange='';
    function indexAt(y){
      let lo=0,hi=count;
      while(lo+1<hi){
        const mid=(lo+hi)>>>1;
        if(offsets[mid]<=y)lo=mid;else hi=mid;
      }
      return lo;
    }
    function render(pin){
      const rect=body.getBoundingClientRect();
      const atEnd=nodes.size>0&&scrollY>0&&scrollY+innerHeight>=document.documentElement.scrollHeight-2;
      let dirty=count;
      if(width!==innerWidth){
        width=innerWidth;
        heights.fill(width<700?104:80);
        dirty=0;
      }
      for(const [i,node] of nodes){
        const height=node.getBoundingClientRect().height;
        if(height && heights[i]!==height){heights[i]=height;dirty=Math.min(dirty,i);}
      }
      for(let i=dirty;i<count;i++)offsets[i+1]=offsets[i]+heights[i];
      const top=atEnd?offsets[count]-innerHeight:-rect.top;
      const first=Math.max(0,indexAt(top)-12);
      const end=Math.min(count,indexAt(top+innerHeight)+13);
      const keep=new Set();
      for(let i=first;i<end;i++)keep.add(i);
      // Never detach a focused element or a row holding pointer capture.
      for(const id of [pin,document.activeElement?.closest('[data-problem-preview]')?.dataset.problemPreview,pointerSort?.source.dataset.problemPreview]){
        if(positions.has(id))keep.add(positions.get(id));
      }
      const indices=[...keep].sort((a,b)=>a-b), range=indices.join(',');
      if(range===lastRange&&dirty===count)return;
      lastRange=range;
      for(const [i,node] of nodes)if(!keep.has(i)){node.remove();nodes.delete(i);}
      body.querySelectorAll('.virtual-gap').forEach(gap=>gap.remove());
      let cursor=body.firstElementChild, start=0;
      function gap(until){
        if(start>=until)return;
        const row=document.createElement('tr');
        row.className='virtual-gap';
        row.setAttribute('aria-hidden','true');
        const cell=row.insertCell();
        cell.colSpan=7;
        cell.style.height=(offsets[until]-offsets[start])+'px';
        body.insertBefore(row,cursor);
      }
      let added=false;
      for(const i of indices){
        gap(i);
        if(!nodes.has(i)){
          scratch.innerHTML=problemRow(rows[i],i,state.context.contest);
          const node=scratch.firstElementChild;
          node.dataset.virtualIndex=i;
          node.setAttribute('aria-rowindex',i+2);
          body.insertBefore(node,cursor);
          nodes.set(i,node);
          added=true;
        }else cursor=cursor.nextElementSibling;
        start=i+1;
      }
      gap(count);
      if(added&&draggable)prepareAlgorithmProblemDragging(rows,filtered);
      if(atEnd)window.scrollTo(scrollX,document.documentElement.scrollHeight);
      if(added)queueTableWindow();
    }
    return {render,positions,control(id,selector){
      render(id);
      return nodes.get(positions.get(id))?.querySelector(selector);
    }};
  }
  function updateTable() {
    const table=$('#problem-table'), rows=filteredProblems(), filtered=Object.values(state.filter).some(Boolean);
    const platformList=state.context.platform&&!state.context.contest&&!state.context.algorithm;
    // A metadata delta can change badges without replacing the problem rows. Filtering only
    // changes the empty message or the platform's drag handles and footer.
    const filterAffectsView=(!rows.length || platformList) && filtered;
    const previous=renderedTables.get(table);
    if(previous && previous.snapshot===stateSnapshot && previous.filterAffectsView===filterAffectsView && previous.rows.length===rows.length &&
       rows.every((row,index)=>row===previous.rows[index]))return;
    const large=rows.length>virtualLimit;
    table.innerHTML=problemTable(large?rows.slice(0,1):rows,filtered,state.context.contest);
    $('#problem-count').textContent=`共 ${rows.length} 道题目 · 所有入口共享同一份代码记录`;
    if(platformList)$('#problem-count').textContent+=filtered?' · 筛选时暂停排序；清除筛选后可拖动或用 Alt + ↑/↓ 调整':' · 平台独立排序，新题追加末尾';
    clearAlgorithmProblemDragState();
    const draggable=rows.length && !(platformList && filtered);
    const virtual=large?createTableWindow(table,rows,draggable,filtered):null;
    renderedTables.set(table,{rows,filterAffectsView,virtual,snapshot:stateSnapshot});
    if(virtual)virtual.render();
    else if(draggable)prepareAlgorithmProblemDragging(rows,filtered);
  }
  function sortedPlatformProblems(items,key){
    const ids=state.platformProblemOrders?.[platformKey(key)]?.problem_ids||[];
    const rank=new Map(ids.map((id,index)=>[id,index]));
    return [...items].sort((a,b)=>(rank.get(a.id)??ids.length)-(rank.get(b.id)??ids.length));
  }
  function algorithmProblemIds(){
    if(state.context.platform&&!state.context.contest&&!state.context.algorithm){if(Object.values(state.filter).some(Boolean))return [];return sortedPlatformProblems(state.problems.filter(p=>platformKey(p.platform)===platformKey(state.context.platform)),state.context.platform).map(p=>p.id);}
    const contestId=state.context.contest;
    if(contestId)return sortedContestProblems(state.problems.filter(problem=>inContest(problem,contestId)),contestId).map(problem=>problem.id);
    const algorithmId=state.context.algorithm;
    if(algorithmId)return sortedAlgorithmProblems(state.problems.filter(problem=>problemAlgorithmIds(problem).includes(algorithmId)),algorithmId).map(problem=>problem.id);
    if(state.route==='problems'&&!state.context.platform)return sortedGlobalProblems(state.problems).map(problem=>problem.id);
    return [];
  }
  function clearAlgorithmDropIndicators(){
    document.querySelectorAll('.algorithm-order-row').forEach(row=>row.classList.remove('drop-before','drop-after'));
  }
  function clearAlgorithmProblemDragState(){
    clearAlgorithmDropIndicators();
    document.querySelectorAll('.algorithm-order-row').forEach(row=>row.classList.remove('is-dragging'));
    document.body.classList.remove('problem-dragging');
  }
  function prepareAlgorithmProblemDragging(rows,filtered){
    // A filtered single row can still move relative to hidden siblings.
    if(rows.length===1 && (!filtered || algorithmProblemIds().length<2))return;
    document.querySelectorAll('#problem-table tbody tr[data-problem-preview]').forEach((row,index)=>{
      if(row.dataset.algorithmProblemRow)return;
      const problemId=row.dataset.problemPreview;
      const title=row.querySelector('.problem-title');
      const order=title?.querySelector('.problem-order');
      if(!problemId||!title||!order)return;
      row.dataset.algorithmProblemRow=problemId;
      row.classList.add('algorithm-order-row');
      const problem=rows[Number(row.dataset.virtualIndex??index)];
      const handle=document.createElement('span');
      handle.className='drag-handle';
      handle.draggable=false;
      handle.dataset.dragAlgorithmProblem=problemId;
      handle.title='拖动调整顺序';
      handle.setAttribute('role','button');
      handle.setAttribute('tabindex','0');
      handle.setAttribute('aria-label',`拖动调整「${problemName(problem)}」的顺序`);
      handle.textContent='⠿';
      title.insertBefore(handle,order);
    });
  }
  async function saveAlgorithmProblemOrder(problemIds,successMessage='题目顺序已更新。'){
    if(state.busy)return;
    const algorithmId=state.context.algorithm;
    const algorithm=algorithmId?state.algorithms.find(item=>item.id===algorithmId):null;
    const contestId=state.context.contest;
    const contest=contestId?state.contests.find(item=>item.id===contestId):null;
    const route=state.route;
    const globalOrder=state.route==='problems'&&!state.context.platform&&!algorithmId;
    const platform=state.context.platform&&!contest&&!algorithm?platformKey(state.context.platform):'';
    if(!algorithm&&!contest&&!globalOrder&&!platform)return;
    if(platform&&Object.values(state.filter).some(Boolean))return;
    state.busy=true;
    document.body.classList.add('problem-dragging');
    try{
      if(platform){
        const result=await api(`/api/platforms/${encodeURIComponent(platform)}/problems/order`,'PUT',{version:state.platformProblemOrders?.[platform]?.version||1,problem_ids:problemIds});
        state.platformProblemOrders[platform]={version:result.platform_order_version,problem_ids:result.problem_ids};
      }else if(globalOrder){
        await api('/api/problems/order','PUT',{version:state.problemOrderVersion,problem_ids:problemIds});
      }else if(contest){
        await api(`/api/contests/${encodeURIComponent(contestId)}/problems/order`,'PUT',{version:contest.version,problem_ids:problemIds});
      }else{
        await api(`/api/algorithms/${encodeURIComponent(algorithmId)}/problems/order`,'PUT',{version:algorithm.version,problem_ids:problemIds});
      }
      await loadState();
      if(state.route===route)updateTable();
      toast(successMessage);
    }catch(error){
      if(error.status===409){
        try{await loadState();}catch(_){ }
      }
      if(state.route===route)updateTable();
      toast(error.message,true);
    }finally{
      state.busy=false;
      document.body.classList.remove('problem-dragging');
      clearAlgorithmProblemDragState();
    }
  }
  function reverseAllProblemOrder(){
    if(state.busy)return;
    const ids=sortedGlobalProblems(state.problems).map(problem=>problem.id).reverse();
    if(ids.length<2)return;
    saveAlgorithmProblemOrder(ids,'题目已逆序排列。');
  }
  function orderedCardIds(kind){
    if(kind==='contest')return sortedContests(state.contests).map(item=>item.id);
    if(kind==='algorithm')return sortedAlgorithms(state.algorithms).map(item=>item.id);
    return [];
  }
  function clearOrderCardDragState(){
    document.querySelectorAll('[data-order-card]').forEach(card=>card.classList.remove('is-dragging','drop-before','drop-after'));
    document.body.classList.remove('card-dragging');
  }
  function orderCardDropAfter(card,event){
    const columns=getComputedStyle(card.parentElement).gridTemplateColumns.split(' ').filter(Boolean).length;
    const rect=card.getBoundingClientRect();
    return columns>1?event.clientX>rect.left+rect.width/2:event.clientY>rect.top+rect.height/2;
  }
  async function saveOrderCardOrder(kind,orderedIds){
    if(state.busy)return;
    const contest=kind==='contest';
    const version=contest?state.contestOrderVersion:state.algorithmOrderVersion;
    state.busy=true;
    document.body.classList.add('card-dragging');
    try{
      await api(contest?'/api/contests/order':'/api/algorithms/order','PUT',{version,ordered_ids:orderedIds});
      await loadState();
      if(contest)updateContests();else updateAlgorithms();
      toast(contest?'比赛顺序已更新。':'算法顺序已更新。');
    }catch(error){
      if(error.status===409)await loadState();
      if(contest&&state.route==='contests')updateContests();
      if(!contest&&state.route==='algorithms')updateAlgorithms();
      toast(error.message,true);
    }finally{
      state.busy=false;
      clearOrderCardDragState();
    }
  }
  function allProblems(platform='') {
    state.context={platform}; state.filter={q:'',platform:'',contest:'',language:''};
    const headerActions=platform
      ? addContestButton(platform)+addProblemButton('',platform)
      : '<button class="btn" data-import-problems>导入</button><button class="btn" data-reverse-problems>逆序排列</button>'+addProblemButton('',platform);
    if(platform){
      const platformContests=sortedContests(state.contests.filter(c=>platformKey(c.platform)===platform));
      const platformProblems=state.problems.filter(p=>platformKey(p.platform)===platform);
      main.innerHTML=`<div class="platform-page"><section class="platform-overview-panel">${pageHeader(platforms[platform]||platformLabel(platform),'整理这个平台的比赛与题目，沉淀每一份解答。',headerActions,'PLATFORM / 平台题库',platformSiteLinks(platform))}<div class="section-head platform-section-head"><h2>平台比赛</h2><span class="count-label">${platformContests.length} 场比赛</span></div>${contestCards(platformContests)}</section><section class="platform-problems-section"><div class="section-head platform-section-head"><h2>平台题目</h2><span class="count-label">${platformProblems.length} 道题目</span></div>${tableArea()}</section></div>`;
    }else{
      main.innerHTML=pageHeader('全部题目','比赛题目与单独添加的题目，统一搜索、查看和编辑。',headerActions,'PROBLEMS / 统一题库')+tableArea();
    }
    updateTable();
  }
  function allContests() {
    state.context={};
    main.innerHTML=pageHeader('完整比赛','把一整场比赛的题目与代码，整理在一起。',addContestButton(),'CONTESTS / 比赛档案')+
      `<div class="cards-toolbar"><input id="contest-search" aria-label="搜索比赛" placeholder="搜索比赛标题…"><select id="contest-platform" aria-label="比赛平台筛选">${option('','全部平台','')}${contestPlatformOptions().map(([k,v])=>option(k,v,'')).join('')}</select><span id="contest-count" class="count-label"></span></div><div id="contest-list"></div>`;
    updateContests();
  }
  function updateContests() {
    const q=$('#contest-search').value.toLowerCase().trim(), platform=$('#contest-platform').value;
    const items=sortedContests(state.contests.filter(c=>(!q||c.title.toLowerCase().includes(q))&&(!platform||platformKey(c.platform)===platformKey(platform))));
    $('#contest-list').innerHTML=items.length?contestCards(items):(q||platform?empty('没有找到匹配的比赛','试着调整关键词或平台筛选。'):contestCards([])); $('#contest-count').textContent=`${items.length} 场比赛`;
  }
  function allAlgorithms() {
    state.context={};
    const categories=[...new Set(state.algorithms.map(a=>a.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
    main.innerHTML=pageHeader('算法模板','在一个算法下管理题目、多份代码和多条参考链接。',addAlgorithmButton(),'ALGORITHMS / 算法积累')+
      `<div class="cards-toolbar algorithm-toolbar"><label class="search-field"><span aria-hidden="true">${icon('search')}</span><input id="algorithm-search" aria-label="搜索算法" placeholder="搜索算法、分类或代码模板…"></label><select id="algorithm-category" aria-label="算法分类筛选">${option('','全部分类','')}${categories.map(value=>option(value,value,'')).join('')}</select><span id="algorithm-count" class="count-label"></span></div><div id="algorithm-list"></div>`;
    updateAlgorithms();
  }
  function buildAlgorithmSearchText(){
    const fields=new Map();
    for(const a of state.algorithms){
      fields.set(a.id,[a.name,a.category,a.description,...a.links.map(link=>link.title),...a.snippets.map(snippet=>snippet.title)]);
    }
    for(const p of state.problems){
      for(const id of problemAlgorithmIds(p))fields.get(id)?.push(p.number,p.name,p.url);
    }
    for(const [id,parts] of fields)fields.set(id,parts.join(' ').toLocaleLowerCase());
    return fields;
  }
  function updateAlgorithms() {
    const q=$('#algorithm-search').value.toLocaleLowerCase().trim(), category=$('#algorithm-category').value;
    if(q && !state.algorithmSearchText)state.algorithmSearchText=buildAlgorithmSearchText();
    const items=sortedAlgorithms(state.algorithms.filter(a=>
      (!category||a.category===category) && (!q||state.algorithmSearchText.get(a.id).includes(q))));
    $('#algorithm-list').innerHTML=items.length?algorithmCards(items):(q||category?empty('没有找到匹配的算法','试着调整关键词或分类筛选。'):algorithmCards([]));
    $('#algorithm-count').textContent=`${items.length} 个算法`;
  }
  function snippetTable(algorithm, snippets) {
    if(!snippets.length)return empty('还没有代码模板','为这个算法添加第一份完整代码。',`<button class="btn primary" data-new-snippet="${esc(algorithm.id)}"><span class="plus">+</span> 添加代码</button>`,true);
    return `<div class="table-wrap"><table class="snippet-table"><thead><tr><th>代码模板</th><th>语言</th><th>最近修改</th><th>操作</th></tr></thead><tbody>${snippets.map(snippet=>`<tr><td><div class="problem-title"><span class="number-box">{ }</span><button class="title-link" data-open-snippet="${esc(snippet.id)}">${esc(snippetName(snippet))}</button></div></td><td><span class="lang-badge">${esc(languages[snippet.language]||snippet.language)}</span></td><td class="date-cell">${time(snippet.updated_at)}</td><td><div class="table-actions"><button class="text-link" data-open-snippet="${esc(snippet.id)}">查看 / 编辑</button></div></td></tr>`).join('')}</tbody></table></div>`;
  }
  function algorithmDetail(algorithm) {
    if(!algorithm){missing('这个算法不存在或已经删除。');return;}
    state.context={algorithm:algorithm.id};state.filter={q:'',platform:'',contest:'',language:''};
    const links=algorithm.links.length?`<div class="link-list">${algorithm.links.map(link=>`<a class="reference-link" href="${safeURL(link.url)}" target="_blank" rel="noopener noreferrer"><span>${esc(link.title||link.url)}</span><small>${esc(link.url)}</small><b aria-hidden="true">↗</b></a>`).join('')}</div>`:'<p class="muted">还没有参考链接。</p>';
    main.innerHTML=`<a class="back-link" href="#algorithms" data-nav="algorithms">← 返回算法模板</a>`+
      pageHeader(algorithm.name,algorithm.description||'这里还没有填写算法说明。',`<button class="btn" data-edit-algorithm="${esc(algorithm.id)}">编辑算法</button>${addProblemButton('','',algorithm.id)}<button class="btn" data-new-snippet="${esc(algorithm.id)}"><span class="plus">+</span> 添加代码</button>`,'ALGORITHM / 算法详情')+
      `<div class="algorithm-info"><span class="algorithm-category">${esc(algorithm.category||'未分类')}</span><span>${algorithm.problem_count||0} 道题目</span><span>${algorithm.snippets.length} 份代码</span><span>${algorithm.links.length} 个链接</span><span>最近修改 ${time(algorithm.updated_at)}</span><button class="text-link danger-text" data-delete-algorithm="${esc(algorithm.id)}">删除算法</button></div>`+
      `<section><div class="section-head"><h2>算法题目</h2><span class="muted">拖动题目左侧手柄调整这里的显示顺序</span></div>${tableArea()}</section>`+
      `<section class="algorithm-section"><div class="section-head"><h2>参考链接</h2><span class="muted">OI Wiki、博客和文档</span></div><div class="panel algorithm-notes"><h3>算法说明</h3><p>${esc(algorithm.description||'暂无说明')}</p><h3>参考资料</h3>${links}</div></section>`+
      `<section><div class="section-head"><h2>代码模板</h2><span class="muted">每份代码独立保存</span></div><div class="panel">${snippetTable(algorithm,algorithm.snippets)}</div></section>`;updateTable();
  }
  function contestDetail(id) {
    const c=state.contests.find(c=>c.id===id);
    if(!c){missing('这场比赛不存在或已经删除。');return;}
    state.context={contest:id};state.filter={q:'',platform:'',contest:'',language:''};
    main.innerHTML=`<a class="back-link" href="#contests" data-nav="contests">← 返回完整比赛</a>`+pageHeader(c.title, '在这里保存的题目，也会同步显示在全部题目中。',`<button class="btn" data-edit-contest="${esc(id)}">编辑比赛</button>${addProblemButton(id,c.platform)}`,`${platformLabel(c.platform)} / 比赛详情`)+
      `<div class="contest-info">${badge(c.platform)}<span>${state.problems.filter(p=>inContest(p,id)).length} 道题目</span><span>创建于 ${time(c.created_at)}</span>${external(c.url,'打开比赛 ↗')}<button class="text-link" data-delete-contest="${esc(id)}">删除比赛</button></div><div class="section-head"><h2>比赛题目</h2><span class="muted">同一题目，只保存一份代码</span></div>`+tableArea();updateTable();
  }
  function missing(message) { main.innerHTML=pageHeader('记录暂不可用',message)+empty('记录不存在','请返回题库，查看最新记录。','<button class="btn primary" data-nav="problems">返回全部题目</button>'); }
  async function renderRoute(route,refresh=true,practice=null) {
    const seq=++renderNumber;
    const navRoute=route.startsWith('contest/')?'contests':route.startsWith('problem/')||route.startsWith('new-problem')?'problems':route.startsWith('algorithm/')||route.startsWith('new-algorithm')?'algorithms':route.startsWith('snippet/')||route.startsWith('new-snippet')?'algorithms':route;
    document.querySelectorAll('[data-nav]').forEach(el=>el.classList.toggle('active',el.closest('nav')&&navRoute.split('?')[0]===el.dataset.nav));
    try {
      if((refresh&&!await loadState())||seq!==renderNumber||route!==state.route)return false;
      state.context={}; const [path,query='']=route.split('?'); const parts=path.split('/');
      if(path==='home'||!path) home();
      else if(path==='contests') allContests();
      else if(path==='problems') allProblems();
      else if(path==='compiler'){
        const id=new URLSearchParams(query).get('problem');
        if(!id)compilerWorkspace();
        else if(practice?.id===id)compilerWorkspace(practice,true);
        else{
          const {problem}=await api(`/api/problems/${encodeURIComponent(id)}`);
          if(seq!==renderNumber||route!==state.route)return;
          compilerWorkspace(practiceSource(problem,problem.tests,0));
        }
      }
      else if(path==='algorithms') allAlgorithms();
      else if(parts[0]==='platform'&&platforms[parts[1]]) allProblems(parts[1]);
      else if(parts[0]==='contest') contestDetail(parts[1]);
      else if(parts[0]==='algorithm') algorithmDetail(state.algorithms.find(a=>a.id===parts[1]));
      else if(parts[0]==='problem') {const d=await api(`/api/problems/${encodeURIComponent(parts[1])}`);if(seq!==renderNumber||route!==state.route)return;problemEditor(d.problem);}
      else if(path==='new-problem') {const qp=new URLSearchParams(query);const c=state.contests.find(c=>c.id===qp.get('contest'));const a=state.algorithms.find(a=>a.id===qp.get('algorithm'));problemEditor({platform:c?.platform||qp.get('platform')||'codeforces',number:'',name:'',url:'',language:'cpp',code:'',contest_id:c?.id||null,algorithm_id:a?.id||null});}
      else if(path==='new-snippet') {const qp=new URLSearchParams(query);const a=state.algorithms.find(a=>a.id===qp.get('algorithm'));if(!a){missing('所属算法不存在或已经删除。');return;}snippetEditor({algorithm_id:a.id,algorithm_name:a.name,title:'',language:'cpp',code:''});}
      else if(parts[0]==='snippet') {const d=await api(`/api/algorithm-snippets/${encodeURIComponent(parts[1])}`);if(seq!==renderNumber||route!==state.route)return;snippetEditor(d.snippet);}
      else {await go('home',{force:true});return;}
      const heading=$('h1',main)?.textContent||'首页';
      document.title='算法档案';
      const toolbarTitle=$('#toolbar-title');if(toolbarTitle)toolbarTitle.textContent=path==='home'||!path?'算法档案':heading;
      window.scrollTo(0,0);return true;
    } catch(e) { if(seq!==renderNumber||route!==state.route)return; main.innerHTML=pageHeader('暂时无法读取数据','请保留启动窗口运行，再尝试重新加载。')+`<div class="error-banner">${esc(e.message)}</div><button class="btn primary" data-retry>重新加载</button>`; }
  }

  function additionalContests(primary, selected){
    const choices=state.contests.filter(c=>c.id!==primary);
    if(!choices.length || !primary)return '';
    return `<details><summary>其他所属比赛（${selected.length}）</summary><div class="contest-choices">${choices.map(c=>`<label><input type="checkbox" name="additional_contest" value="${esc(c.id)}"${selected.includes(c.id)?' checked':''}> ${esc(c.title)}</label>`).join('')}</div></details>`;
  }
  function refreshContestChoices(){
    const select=$('#editor-contest'),box=$('#contest-extra');
    if(!select||!box)return;
    const selected=[...box.querySelectorAll('input:checked')].map(input=>input.value).filter(id=>id!==select.value);
    box.innerHTML=additionalContests(select.value,selected);
  }
  function contestSelect(selected) { return option('','未关联比赛',selected||'')+state.contests.map(c=>option(c.id,c.title,selected)).join(''); }
  function algorithmSelect(selected) { return option('','未关联算法',selected||'')+sortedAlgorithms(state.algorithms).map(a=>option(a.id,a.name,selected)).join(''); }
  function algorithmTagChips(ids){
    return ids.map(id=>{
      const name=state.algorithmsById.get(id)?.name||'算法';
      return `<button type="button" class="study-tag" data-remove-algorithm-tag="${esc(id)}" aria-label="移除标签：${esc(name)}" title="移除：${esc(name)}"><span>${esc(name)}</span><b aria-hidden="true">×</b></button>`;
    }).join('');
  }
  function studyFields(p){
    if(!localStudy)return `<label class="field"><span>所属算法 <small>可选</small></span><select name="algorithm_id" id="editor-algorithm">${algorithmSelect(p.algorithm_id)}</select></label>`;
    const ids=state.editor.tagIds,initial=!p.id&&ids.length===1?ids[0]:'';
    return `<label class="field"><span>补题状态</span><select name="study_status" id="editor-study-status">${Object.entries(studyLabels).map(([k,v])=>option(k,v,studyStatus(p))).join('')}</select></label>
      <div class="field full"><label for="editor-algorithm">算法标签 <small>可多选</small></label><select id="editor-algorithm" aria-label="添加算法标签">${option('','选择要添加的算法…',initial)}${sortedAlgorithms(state.algorithms).map(a=>option(a.id,a.name,initial)).join('')}</select><div class="study-tags" id="editor-algorithm-tags" aria-live="polite">${algorithmTagChips(ids)}</div>${state.algorithms.length?'':'<small>可先到「算法模板」新建算法，再回来添加标签。</small>'}</div>
      <label class="field full"><span>错题笔记 <small>可选，代码可留空</small></span><textarea name="mistake_note" id="editor-mistake-note" rows="3" placeholder="记下卡住的位置、错因或下次要检查的边界。"></textarea></label>`;
  }
  function changeAlgorithmTag(id,remove=false){
    if(!id||!state.algorithmsById.has(id)||state.editor?.kind!=='problem')return;
    const ids=state.editor.tagIds;
    state.editor.tagIds=remove?ids.filter(tag=>tag!==id):ids.includes(id)?ids:[...ids,id];
    $('#editor-algorithm-tags').innerHTML=algorithmTagChips(state.editor.tagIds);
    $('#editor-algorithm').value='';
    $('#editor-algorithm').focus({preventScroll:true});updateSaveState();
  }
  function normalizeCphTests(tests) {
    if(!Array.isArray(tests)||!tests.length)return [{input:'',output:''}];
    return tests.map(item=>({input:String(item?.input??''),output:String(item?.output??'')}));
  }
  function cphUtf8Bytes(value) {
    return new TextEncoder().encode(String(value??'')).length;
  }
  function validateCphTestSizes(tests) {
    let total=0;
    for(const [index,item] of (tests||[]).entries()){
      for(const [field,label] of [['input','输入'],['output','期望输出']]){
        const bytes=cphUtf8Bytes(item?.[field]);
        if(bytes>MAX_CPH_CASE_BYTES){
          toast(`第 ${index+1} 个测试用例的${label}不能超过 1 MiB。`,true);
          return false;
        }
        total+=bytes;
      }
    }
    if(total>MAX_CPH_SUITE_BYTES){
      toast('所有测试用例的输入和期望输出合计不能超过 2 MiB。',true);
      return false;
    }
    return true;
  }
  function currentCphTest() {
    if(state.editor?.kind!=='problem')return null;
    const tests=state.editor.tests;
    return tests[state.cph.active]||tests[0]||null;
  }
  function commitCphFields() {
    const test=currentCphTest();
    if(!test)return;
    const input=$('#cph-input'), output=$('#cph-expected-output');
    if(input)test.input=input.value;
    if(output)test.output=output.value;
  }
  function cphInputSignature(code=$('#code-input')?.value||'',tests=state.editor?.tests||[],timeLimit=$('#cph-time-limit')?.value||'3000'){
    return JSON.stringify({code,tests:tests.map(test=>({input:test.input,output:test.output})),timeLimit:Number(timeLimit)||3000});
  }
  function cphResultsStale(){
    return !!state.cph.compile&&!!state.cph.testedSignature&&state.cph.testedSignature!==cphInputSignature();
  }
  function updateCphResultFreshness(){
    if(state.editor?.kind!=='problem'||!state.cph.compile)return;
    const stale=cphResultsStale();
    if(stale===!!state.cph.showingStale)return;
    state.cph.showingStale=stale;
    for(const tab of main.querySelectorAll('[data-cph-case]')){
      const item=state.cph.results[tab.dataset.cphCase];
      if(!item)continue;
      tab.classList.toggle('has-stale',stale);
      const marker=tab.querySelector('i');if(marker)marker.title=stale?'需重新运行':cphStatusLabel(item.status);
    }
    renderCphResults();
  }
  function cphStatusLabel(status) {
    return ({passed:'通过',wrong_answer:'答案错误',runtime_error:'运行错误',time_limit:'超时',output_limit:'输出超限',cancelled:'已停止'}[status]||status||'');
  }
  function cphTestPanel(p) {
    const tests=normalizeCphTests(p.tests);
    const active=Math.min(state.cph.active,tests.length-1);
    state.cph.active=active;
    const current=tests[active];
    const existing=!!p.id||!!p.standalone;
    return `<section class="cph-runner" aria-labelledby="cph-title"><div class="cph-runner-head"><div><div class="cph-kicker">CPH COMPATIBLE / LOCAL RUNNER</div><h2 id="cph-title">测试用例</h2><p>编译当前编辑器中的代码，不会自动提交到在线评测。</p></div><div class="cph-head-actions"><input type="file" id="cph-import-file" accept=".prob,.json,application/json" hidden><button type="button" class="btn small" data-import-cph>导入 .prob</button><button type="button" class="btn small" data-export-cph>导出 CPH</button>${p.standalone?'':`<button type="button" class="btn small" data-save-cph-tests ${existing?'':'disabled'}>保存用例</button>`}</div></div><div class="cph-case-tabs" id="cph-case-tabs" role="tablist" aria-label="测试用例">${tests.map((test,index)=>`<button type="button" class="cph-case-tab${index===active?' active':''}${state.cph.results[index]?.status?' has-'+esc(state.cph.results[index].status):''}" role="tab" aria-selected="${index===active}" data-cph-case="${index}"><span>${index+1}</span>${state.cph.results[index]?.status?`<i title="${esc(cphStatusLabel(state.cph.results[index].status))}"></i>`:''}</button>`).join('')}<button type="button" class="cph-add-case" data-add-cph-test aria-label="添加测试用例">+</button><button type="button" class="cph-remove-case" data-remove-cph-test aria-label="删除当前测试用例" ${tests.length<=1?'disabled':''}>−</button></div><div class="cph-case-editor"><label><span>输入</span><textarea id="cph-input" spellcheck="false" wrap="off" placeholder="标准输入">${esc(current.input)}</textarea></label><label><span>期望输出</span><textarea id="cph-expected-output" spellcheck="false" wrap="off" placeholder="逐行比较时忽略每行首尾空白">${esc(current.output)}</textarea></label></div><div class="cph-runbar"><label class="cph-time-limit"><span>单例时限</span><input type="number" id="cph-time-limit" min="50" max="30000" step="50" value="${Number(state.cph.timeLimit)||3000}" aria-label="单个测试用例时限（毫秒）"><b>ms</b></label><span class="cph-tests-state" id="cph-tests-state">${cphTestsDirty()?(p.standalone?'● 草稿尚未保存':'● 用例尚未保存'):(p.standalone?'✓ '+draftSavedLabel:'✓ 用例已保存')}</span><div class="cph-run-actions"><button type="button" class="btn small" data-run-cph-current ${existing?'':'disabled'}>运行当前</button><button type="button" class="btn small primary" data-run-cph-all ${existing?'':'disabled'}>运行全部</button><button type="button" class="btn small danger" data-stop-cph hidden>停止</button></div></div><div class="cph-results" id="cph-results" aria-live="polite"></div><div class="cph-source">兼容格式与评测行为参考 <strong>CPH</strong>，原作者 <strong>Divyanshu Agrawal</strong> · <a href="https://github.com/agrawal-d/cph" target="_blank" rel="noopener noreferrer">GitHub 仓库</a> · ${esc('GPL-3.0-or-later')}。本功能为算法档案独立实现。</div></section>`;
  }
  function renderCphCaseTabs() {
    if(state.editor?.kind!=='problem')return;
    const tests=state.editor.tests;
    state.cph.active=Math.max(0,Math.min(state.cph.active,tests.length-1));
    const current=tests[state.cph.active];
    const tabs=$('#cph-case-tabs');
    if(tabs){
      const stale=cphResultsStale();
      tabs.innerHTML=tests.map((test,index)=>`<button type="button" class="cph-case-tab${index===state.cph.active?' active':''}${state.cph.results[index]?.status?' has-'+esc(state.cph.results[index].status):''}${stale&&state.cph.results[index]?.status?' has-stale':''}" role="tab" aria-selected="${index===state.cph.active}" data-cph-case="${index}"><span>${index+1}</span>${state.cph.results[index]?.status?`<i title="${stale?'结果需重新运行：代码或用例已更改。':esc(cphStatusLabel(state.cph.results[index].status))}"></i>`:''}</button>`).join('')+'<button type="button" class="cph-add-case" data-add-cph-test aria-label="添加测试用例">+</button><button type="button" class="cph-remove-case" data-remove-cph-test aria-label="删除当前测试用例" '+(tests.length<=1?'disabled':'')+'>−</button>';
    }
    if($('#cph-input'))$('#cph-input').value=current.input;
    if($('#cph-expected-output'))$('#cph-expected-output').value=current.output;
    updateCphTestsState();
  }
  function updateCphTestsState(dirty) {
    const el=$('#cph-tests-state');
    if(!el||state.editor?.kind!=='problem')return;
    const standalone=state.editor.entity?.standalone;
    dirty??=standalone?isDirty():cphTestsDirty();
    el.className=`cph-tests-state${dirty?' dirty':''}`;
    if(standalone){
      el.classList.toggle('unsaved',!dirty&&!state.editor.hasSavedDraft);
      el.textContent=dirty?'● 草稿尚未保存':playgroundStatus();
      if(state.editor.practice){
        const title=$('#cph-title'),label=`测试用例 · ${state.editor.tests.length} 组`;
        if(title.textContent!==label)title.textContent=label;
      }
    }else el.textContent=dirty?'● 用例尚未保存':'✓ 用例已保存';
  }
  function addCphTest() {
    if(state.editor?.kind!=='problem')return;
    commitCphFields();
    if(state.editor.tests.length>=100){toast('单道题目最多保存 100 个测试用例。',true);return;}
    state.editor.tests.push({input:'',output:''});
    state.cph.active=state.editor.tests.length-1;
    renderCphCaseTabs();
    updateSaveState();
    updateCphResultFreshness();
    $('#cph-input')?.focus();
  }
  function removeCphTest() {
    if(state.editor?.kind!=='problem'||state.editor.tests.length<=1)return;
    state.editor.tests.splice(state.cph.active,1);
    state.cph.results={};
    state.cph.active=Math.max(0,state.cph.active-1);
    renderCphCaseTabs();
    renderCphResults();
    updateSaveState();
    updateCphResultFreshness();
  }
  function activateCphTest(index) {
    if(state.editor?.kind!=='problem'||!Number.isInteger(index))return;
    commitCphFields();
    state.cph.active=Math.max(0,Math.min(index,state.editor.tests.length-1));
    renderCphCaseTabs();
  }
  function renderCphResults() {
    const target=$('#cph-results');
    if(!target||state.editor?.kind!=='problem')return;
    const compile=state.cph.compile;
    const results=Object.entries(state.cph.results||{}).sort((a,b)=>Number(a[0])-Number(b[0]));
    if(!compile&&!results.length){target.innerHTML='';return;}
    let html=cphResultsStale()?`<div class="cph-stale-note" role="status">代码或输入已更改，旧结果仅供参考；重新运行以验证当前内容。</div>`:'';
    if(compile&&compile.status!=='success'){
      const setupAction=compile.status==='compiler_missing'||compile.status==='compiler_error'?`<button type="button" class="btn small primary" data-open-compiler-settings>选择 g++ 编译器</button>`:'';
      html+=`<div class="cph-compile ${esc(compile.status)}"><div><strong>${compile.status==='compiler_missing'?'未找到 C++ 编译器':compile.status==='output_limit'?'编译输出超限（已截断）':'编译失败'}</strong><span>${Number(compile.elapsed_ms)||0} ms</span></div><pre>${esc(compile.stderr||compile.stdout||'编译器没有返回详细信息。')}</pre>${setupAction?`<div class="cph-compile-action">${setupAction}<span>请在设置中选择完整 MinGW 工具链里的 bin\\g++.exe。</span></div>`:''}</div>`;
    }else{
      const passed=results.filter(([,item])=>item.status==='passed').length;
      html+=`<div class="cph-summary"><strong>${passed} / ${results.length} 通过</strong><span>编译 ${Number(compile?.elapsed_ms)||0} ms${state.cph.totalMs?` · 运行 ${state.cph.totalMs} ms`:''}</span></div>`;
      const currentIndex=state.cph.active;
      const current=results.find(([index])=>Number(index)===currentIndex);
      if(current){
        const item=current[1];
        html+=`<div class="cph-result ${esc(item.status)}"><div class="cph-result-head"><span class="cph-status">${esc(cphStatusLabel(item.status))}</span><span>用例 ${Number(current[0])+1} · ${Number(item.elapsed_ms)||0} ms · 退出码 ${esc(item.return_code)}</span></div><div class="cph-output-grid"><div><span>实际输出${item.stdout_truncated?'（已截断，超过 1 MiB）':''}</span><pre>${esc(item.stdout||'（空）')}</pre></div><div><span>错误输出${item.stderr_truncated?'（已截断，超过 1 MiB）':''}</span><pre>${esc(item.stderr||'（空）')}</pre></div></div></div>`;
      }else{
        html+=`<div class="cph-result-note">切换到带结果标记的用例查看输出。</div>`;
      }
    }
    target.innerHTML=html;
  }
  function setCphRunning(running) {
    state.cph.running=running;
    const all=$('[data-run-cph-all]'), current=$('[data-run-cph-current]'), stop=$('[data-stop-cph]');
    if(all)all.hidden=running;
    if(current)current.hidden=running;
    if(stop)stop.hidden=!running;
  }
  function newCphRunId() {
    if(globalThis.crypto?.randomUUID)return globalThis.crypto.randomUUID().replace(/[^A-Za-z0-9_-]/g,'').slice(0,80);
    return `run-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }
  async function runCphTests(allCases=false) {
    if(state.busy||state.cph.running||state.editor?.kind!=='problem')return;
    const runEditor=state.editor;
    const runCph=state.cph;
    const problem=state.editor.entity;
    if(!problem.id&&!problem.standalone){toast('请先保存题目，再运行测试。',true);return;}
    commitCphFields();
    const tests=allCases?state.editor.tests:[currentCphTest()];
    if(!tests.length||tests.some(test=>!test)){toast('请先填写测试用例。',true);return;}
    if(!validateCphTestSizes(tests))return;
    const activeAtStart=state.cph.active;
    const testedSignature=cphInputSignature();
    const timeLimit=Math.max(50,Math.min(30000,Number($('#cph-time-limit')?.value)||3000));
    state.cph.timeLimit=timeLimit;
    const runId=newCphRunId();
    state.cph.runId=runId;
    state.cph.compile=null;
    state.cph.results={};
    state.cph.totalMs=0;
    setCphRunning(true);
    renderCphResults();
    try{
      const endpoint=problem.standalone?'/api/compiler/run':`/api/problems/${encodeURIComponent(problem.id)}/run`;
      const result=await api(endpoint,'POST',{run_id:runId,code:$('#code-input').value,tests,time_limit_ms:timeLimit});
      if(state.editor!==runEditor||state.cph!==runCph||state.cph.runId!==runId)return;
      state.cph.testedSignature=testedSignature;
      state.cph.compile=result.compile;
      state.cph.totalMs=result.elapsed_ms;
      result.cases.forEach(item=>{
        const index=allCases?item.ordinal-1:activeAtStart;
        state.cph.results[index]=item;
      });
      if(result.cancelled)toast('测试运行已停止。');
      else if(result.ok)toast(allCases?'全部测试通过。':`测试 ${activeAtStart+1} 通过。`);
      else if(result.compile?.status!=='success')toast('编译失败，请查看测试面板。',true);
      else toast('测试未通过，请查看测试面板。',true);
    }catch(error){
      if(state.editor!==runEditor||state.cph!==runCph||state.cph.runId!==runId)return;
      state.cph.compile={status:'runner_error',elapsed_ms:0,stderr:error.message,stdout:''};
      toast(error.message,true);
    }finally{
      if(state.editor===runEditor&&state.cph===runCph&&state.cph.runId===runId){
        setCphRunning(false);
        renderCphCaseTabs();
        renderCphResults();
      }
    }
  }
  async function stopCphTests() {
    if(!state.cph.running||!state.cph.runId)return;
    const endpoint=state.editor.entity.standalone?'/api/compiler/run/stop':`/api/problems/${encodeURIComponent(state.editor.entity.id)}/run/stop`;
    try{await api(endpoint,'POST',{run_id:state.cph.runId});toast('正在停止测试…');}
    catch(error){toast(error.message,true);}
  }
  async function saveCphTests(quiet=false) {
    if(state.busy||state.editor?.kind!=='problem')return false;
    const problem=state.editor.entity;
    if(problem.standalone)return savePlaygroundDraft(quiet);
    if(!problem.id){if(!quiet)toast('请先保存题目，再保存测试用例。',true);return false;}
    commitCphFields();
    const editor=state.editor;
    const tests=editor.tests.map(item=>({input:item.input,output:item.output}));
    if(!validateCphTestSizes(tests))return false;
    state.busy=true;
    try{
      const result=await api(`/api/problems/${encodeURIComponent(problem.id)}/tests`,'PUT',{tests,version:problem.version});
      if(state.editor!==editor)return true;
      problem.version=result.version;
      editor.initialTests=JSON.stringify(normalizeCphTests(result.tests));
      state.cph.active=Math.min(state.cph.active,state.editor.tests.length-1);
      renderCphCaseTabs();updateSaveState();
      if(!quiet)toast('测试用例已保存。');
      return true;
    }catch(error){toast(error.message,true);return false;}
    finally{state.busy=false;}
  }
  function extractCphTests(value) {
    const items=Array.isArray(value)?value:Array.isArray(value?.tests)?value.tests:Array.isArray(value?.testcases)?value.testcases:null;
    if(!items)throw new Error('文件中没有可导入的 tests 用例。');
    const tests=items.map(item=>{
      const source=item?.testcase&&typeof item.testcase==='object'?item.testcase:item;
      if(!source||typeof source!=='object')throw new Error('CPH 用例格式不正确。');
      return {input:String(source.input??''),output:String(source.output??'')};
    });
    if(!tests.length)throw new Error('文件中没有测试用例。');
    if(tests.length>100)throw new Error('单道题目最多保存 100 个测试用例。');
    return tests;
  }
  async function importCphFile(file) {
    if(!file||state.editor?.kind!=='problem')return;
    const editor=state.editor;
    if(file.size>10*1024*1024){toast('CPH 用例文件不能超过 10 MiB。',true);return;}
    try{
      const tests=extractCphTests(JSON.parse(await file.text()));
      if(state.editor!==editor)return;
      state.editor.tests=tests;state.cph.active=0;state.cph.results={};state.cph.compile=null;
      renderCphCaseTabs();renderCphResults();updateSaveState();
      if(state.editor.entity.id&&await saveCphTests(true))toast(`已导入并保存 ${tests.length} 个 CPH 测试用例。`);
      else if(state.editor.entity.standalone&&await savePlaygroundDraft(true))toast(`已导入 ${tests.length} 个测试用例到代码试跑草稿。`);
      else if(!state.editor.entity.id)toast(`已导入 ${tests.length} 个测试用例，保存题目时会一并写入。`);
    }catch(error){toast(error instanceof SyntaxError?'CPH 用例文件不是有效 JSON。':error.message,true);}
    finally{const input=$('#cph-import-file');if(input)input.value='';}
  }
  function exportCphFile() {
    if(state.editor?.kind!=='problem')return;
    commitCphFields();
    const problem=state.editor.entity;
    const payload={
      name:[problem.number,problem.name].filter(Boolean).join(' - ')||'AlgoArchive CPH',
      url:problem.url||'',
      tests:state.editor.tests.map((item,index)=>({id:Date.now()+index,input:item.input,output:item.output})),
      interactive:false,
      memoryLimit:1024,
      timeLimit:Math.max(50,Math.min(30000,Number($('#cph-time-limit')?.value)||3000)),
      srcPath:problem.code_path||'main.cpp',
      group:'local',
      local:true
    };
    const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json;charset=utf-8'}));
    const link=document.createElement('a');
    const base=([problem.number,problem.name].filter(Boolean).join('-')||'code-playground').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_');
    link.href=url;link.download=`${base}.prob`;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),0);
    toast('已导出 CPH 兼容 .prob 文件。');
  }
  function readPlaygroundForm() {
    const code=$('#code-input');
    return code?{code:code.value}:null;
  }
  function playgroundStatus(){
    return state.editor.hasSavedDraft?'✓ '+draftSavedLabel:'尚未保存';
  }
  // Never pass the problem's code, solutions, lock or write identity to the runner.
  function practiceSource(problem,tests,active){
    return {id:problem.id,name:problem.name,tests:normalizeCphTests(tests),active};
  }
  function practiceProblem(){
    const editor=state.editor;
    if(!editor?.entity?.id||editor.kind!=='problem')return;
    if(state.cph.running){toast('请先停止正在运行的测试。',true);return;}
    commitCphFields();
    if(cphTestsDirty()){toast('用例有修改，请先点「保存用例」再试跑。',true);return;}
    const practice=practiceSource(editor.entity,editor.tests,state.cph.active);
    return go(`compiler?problem=${encodeURIComponent(practice.id)}`,{practice});
  }
  function loadPlaygroundDraft(key) {
    try{
      const value=JSON.parse(localStorage.getItem(key)||'null');
      if(value&&typeof value==='object'){
        return {
          code:typeof value.code==='string'?value.code:PLAYGROUND_DEFAULT_CODE,
          tests:normalizeCphTests(value.tests),
          timeLimit:Math.max(50,Math.min(30000,Number(value.timeLimit)||3000))
        };
      }
    }catch(_){}
    return null;
  }
  async function savePlaygroundDraft(quiet=false) {
    if(state.editor?.kind!=='problem'||!state.editor.entity?.standalone)return false;
    commitCphFields();
    const code=$('#code-input')?.value??'';
    const timeLimit=Math.max(50,Math.min(30000,Number($('#cph-time-limit')?.value)||3000));
    if(!validateCphTestSizes(state.editor.tests))return false;
    const draft={format:1,code,tests:state.editor.tests.map(item=>({input:item.input,output:item.output})),timeLimit,savedAt:new Date().toISOString()};
    try{localStorage.setItem(state.editor.draftKey,JSON.stringify(draft));}
    catch(_){toast('草稿无法写入浏览器本地存储，请先复制代码保留。',true);return false;}
    state.editor.initial=JSON.stringify({code});
    state.editor.hasSavedDraft=true;
    state.editor.initialTests=JSON.stringify(state.editor.tests);
    state.editor.initialTimeLimit=timeLimit;
    state.cph.timeLimit=timeLimit;
    updateSaveState();
    if(!quiet)toast(localStudy?'代码试跑草稿已保存在当前浏览器。':'草稿已暂存。'+demoSaveNotice);
    return true;
  }
  function resetPlayground() {
    const {practice,draftKey,lockKey}=state.editor;
    if(!window.confirm(practice?'清空本题的试跑草稿并恢复原题用例？原题和普通试跑草稿不会改变。':'确定清空代码试跑草稿吗？此操作不会影响题库中的代码。'))return;
    try{localStorage.removeItem(draftKey);localStorage.removeItem(lockKey);}
    catch(_){toast('无法清空浏览器中的试跑草稿。',true);return;}
    compilerWorkspace(practice);
    toast('代码试跑草稿已清空。');
  }
  function compilerMissingHTML(detail='') {
    return `<div class="compiler-missing-banner"><div class="compiler-missing-mark" aria-hidden="true">!</div><div><strong>未找到 C++ 编译器</strong><p>代码试跑需要完整的 MinGW-w64 工具链。请安装或解压 MinGW，然后选择其中的 <code>bin\\g++.exe</code>。${detail?`<span>${esc(detail)}</span>`:''}</p></div><button type="button" class="btn primary" data-open-compiler-settings>选择 g++ 编译器</button></div>`;
  }
  async function refreshCompilerAvailability() {
    const target=$('#compiler-availability');
    if(!target)return;
    try{
      const result=await api('/api/settings');
      state.settings=result.settings;
      const compiler=result.settings?.compiler||{};
      target.innerHTML=compiler.available?'':compilerMissingHTML(compiler.path?'当前路径无法执行。':'');
    }catch(error){
      target.innerHTML=compilerMissingHTML(error.message);
    }
  }
  function compilerWorkspace(practice=null,fromProblem=false) {
    const suffix=practice?':'+practice.id:'';
    const draftKey=PLAYGROUND_DRAFT_KEY+suffix,lockKey=PLAYGROUND_LOCK_KEY+suffix;
    const saved=loadPlaygroundDraft(draftKey);
    const hasSavedDraft=!!saved;
    // An explicit handoff takes the current problem cases. Reload restores the saved working copy.
    const tests=normalizeCphTests(fromProblem?practice.tests:saved?.tests??practice?.tests);
    const draft={code:saved?.code??PLAYGROUND_DEFAULT_CODE,tests,timeLimit:saved?.timeLimit??3000};
    const p={standalone:true,id:null,number:'',name:'代码试跑',url:'',language:'cpp',code:draft.code,tests:draft.tests,code_path:'main.cpp'};
    try{p.code_locked=localStorage.getItem(lockKey)==='true';}catch(_){}
    state.context={};
    state.cph={active:practice?.active??0,results:{},compile:null,running:false,runId:'',totalMs:0,timeLimit:draft.timeLimit};
    state.editor={kind:'problem',entity:p,practice,draftKey,lockKey,hasSavedDraft,tests,initial:'',initialTests:JSON.stringify(saved?.tests??tests),initialTimeLimit:draft.timeLimit};
    const description=practice?'草稿单独保存，不会修改原题的代码和用例。':'在独立草稿中编译 C++ 并用多组测试数据快速验证，不会写入题库。';
    const heading=practice?`<span class="practice-title">${esc(practice.name)}</span>`:'';
    const back=practice?`<div class="practice-back"><a class="back-link" href="#problem/${esc(practice.id)}" data-nav="problem/${esc(practice.id)}">← 返回原题编辑页</a></div>`:'';
    main.innerHTML=back+pageHeader('代码试跑',description,`<button type="button" class="btn" data-reset-playground>清空草稿</button><button type="submit" form="playground-form" class="btn primary" id="save-playground">保存草稿 <span aria-hidden="true">↵</span></button>`,'COMPILER / 本地试跑',heading)+
      `<div id="compiler-availability" class="compiler-availability" aria-live="polite"></div><div id="editor-error" class="error-banner" role="alert"></div><form id="playground-form" class="editor-panel" novalidate><div class="editor-toolbar"><div class="editor-title"><span aria-hidden="true">&gt;_</span><strong>源代码</strong><span class="playground-language">C++ · GNU++14</span></div><div class="actions">${editorShortcutHints()}<button type="button" class="btn small" data-copy-code>复制代码</button></div></div><div class="code-editor"><div class="gutter" aria-hidden="true"><div id="line-numbers"></div></div><div class="code-stage"><div class="code-selection-band" id="code-selection-band" aria-hidden="true"></div><pre aria-hidden="true" id="highlight-pre"><code id="highlight-code"></code></pre><textarea name="code" id="code-input" aria-label="代码试跑编辑器" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off"></textarea></div></div><div class="editor-status"><span id="save-state" class="save-state saved">${hasSavedDraft?'✓ '+draftSavedLabel:'尚未保存'}</span><span id="cursor-status">第 1 行，第 1 列</span><span id="code-file-type">UTF-8 · .cpp</span></div></form><div class="below-editor"><span>${localStudy?'草稿只保存在当前浏览器；切题、备份和题库导出均不会包含这里的临时代码。':demoSaveNotice}</span><span>使用设置中的 g++ 编译器</span></div>`+
      cphTestPanel(p);
    $('#code-input').value=draft.code;
    state.editor.initial=JSON.stringify(readPlaygroundForm());
    // Set values directly: HTML parsing drops a leading newline in a textarea.
    renderCphCaseTabs();
    highlightCode();updateCursor();
    const importInput=$('#cph-import-file');
    if(importInput)importInput.addEventListener('change',()=>importCphFile(importInput.files?.[0]));
    refreshCompilerAvailability();
  }
  function solutionCopies(problem){
    return [{name:'主代码',language:problem.language||'cpp',code:problem.code||''},
      ...(problem.solutions||[]).map(item=>({...item}))];
  }
  function captureSolution(){
    const editor=state.editor;
    const current=editor.copies[editor.activeCopy];
    current.code=$('#code-input').value;
    current.language=$('#editor-language').value;
  }
  function paintSolutionTabs(list, copies, index, choose, focusActive=false){
    list.replaceChildren(...copies.map((copy,i)=>{
      const button=document.createElement('button');
      button.type='button';
      button.className='solution-tab';
      button.textContent=copy.name;
      button.title=copy.name;
      button.setAttribute('aria-pressed',String(i===index));
      button.tabIndex=i===index?0:-1;
      button.onclick=()=>{ if(i!==index)choose(i); };
      button.onkeydown=event=>{
        const count=copies.length;
        const next={ArrowLeft:(i+count-1)%count,ArrowRight:(i+1)%count,Home:0,End:count-1}[event.key];
        if(next===undefined)return;
        event.preventDefault();
        if(next!==i)choose(next);
      };
      return button;
    }));
    const active=list.children[index];
    if(focusActive)active.focus({preventScroll:true});
    const bounds=list.getBoundingClientRect(), tab=active.getBoundingClientRect();
    if(tab.right>bounds.right)list.scrollLeft+=tab.right-bounds.right;
    else if(tab.left<bounds.left)list.scrollLeft-=bounds.left-tab.left;
  }
  function displaySolution(index, focusActive=false){
    const editor=state.editor, copies=editor.copies;
    editor.activeCopy=index;
    paintSolutionTabs($('#solution-tabs'),copies,index,next=>{
      captureSolution();
      displaySolution(next,true);
    },focusActive);
    for(const button of document.querySelectorAll('[data-edit-solution]:not([data-edit-solution="add"])'))button.hidden=index===0;
    $('#code-input').value=copies[index].code;
    $('#editor-language').value=copies[index].language;
    $('#code-file-type').textContent='UTF-8 · '+(extensions[copies[index].language]||'.txt');
    highlightCode();updateCursor();updateCphResultFreshness();
  }
  function bindSolutions(p){
    const editor=state.editor;
    editor.copies=solutionCopies(p);editor.activeCopy=0;
    const toolbar=$('#problem-form .editor-toolbar');
    toolbar.insertAdjacentHTML('beforebegin',`<div class="solution-picker">
      <div class="solution-heading"><strong>代码方案</strong><div class="solution-tools">
        <button type="button" data-edit-solution="add"><span aria-hidden="true">＋</span> 添加代码</button>
        <button type="button" data-edit-solution="rename">重命名</button>
        <button type="button" data-edit-solution="remove" aria-label="移除这份代码">移除</button>
      </div></div>
      <div id="solution-tabs" class="solution-tabs" role="group" aria-label="切换代码方案"></div></div>`);
    toolbar.previousElementSibling.onclick=e=>{
      const action=e.target.closest('[data-edit-solution]')?.dataset.editSolution;
      if(!action||editor.entity.code_locked||state.busy)return;
      captureSolution();
      let index=editor.activeCopy;
      if(action==='remove'){
        if(!index||!confirm('移除「'+editor.copies[index].name+'」？保存题目后生效。'))return;
        editor.copies.splice(index,1);index=Math.min(index,editor.copies.length-1);
      }else{
        if(action==='add'&&editor.copies.length>=21){toast('每题最多添加 20 份其他代码',true);return;}
        const name=prompt('代码方案名称',action==='add'?'解法 '+(editor.copies.length+1):editor.copies[index].name)?.trim();
        if(!name)return;
        if(name.length>80){toast('方案名称最多 80 个字符',true);return;}
        if(action==='add'){editor.copies.push({name,language:editor.copies[index].language,code:''});index=editor.copies.length-1;}
        else editor.copies[index].name=name;
      }
      displaySolution(index,true);
      $('#code-input').dispatchEvent(new Event('input',{bubbles:true}));
    };
    displaySolution(0);
  }
  function problemEditor(p) {
    state.context={};
    p.tests=normalizeCphTests(p.tests);
    state.cph={active:0,results:{},testedSignature:'',compile:null,running:false,runId:'',totalMs:0};
    state.editor={kind:'problem',entity:{...p},tagIds:problemAlgorithmIds(p),tests:normalizeCphTests(p.tests),initial:'',initialTests:JSON.stringify(normalizeCphTests(p.tests))};
    state.editor.returnContext=history.state?.problemEditorEntry===true?history.state.problemListOrigin||null:null;
    const back=state.editor.returnContext?.route||(p.contest_id?`contest/${p.contest_id}`:p.algorithm_id?`algorithm/${p.algorithm_id}`:'problems');
    const backLabel=state.editor.returnContext?.route==='home'?'返回首页':state.editor.returnContext?.route==='problems'?'返回全部题目':state.editor.returnContext?.route?.startsWith('platform/')?'返回平台题库':state.editor.returnContext?.route?.startsWith('contest/')?'返回比赛题目':state.editor.returnContext?.route?.startsWith('algorithm/')?'返回算法题目':p.contest_id?'返回所属比赛':p.algorithm_id?'返回所属算法':'返回全部题目';
    main.innerHTML=`<a class="back-link" href="#${esc(back)}" data-nav="${esc(back)}" data-return-problem-list>← ${backLabel}</a>`+pageHeader(p.id?'题目与代码':'添加一道题目',p.id?'修改会同步到所属比赛、所属算法与全部题目。':'可以直接保存，也可以关联到已有比赛或算法。',`<button class="btn primary" type="submit" form="problem-form" id="save-problem">保存${p.id?'修改':'题目'} <span aria-hidden="true">↵</span></button>`,p.id?'EDITOR / 代码工作台':'NEW PROBLEM / 新的积累')+
      `<div id="editor-error" class="error-banner" role="alert"></div><form id="problem-form" class="editor-panel" autocomplete="off" novalidate><div class="form-grid">${platformInputHTML('editor-platform',p.platform)}<label class="field wide"><span>题目名称</span><input name="name" autocomplete="off" required maxlength="300" placeholder="给这道题一个熟悉的名字" value="${esc(p.name)}"></label><label class="field full"><span>题目链接</span><input name="url" type="text" autocomplete="off" required maxlength="2048" placeholder="粘贴任意题目页面链接，或先填写备注" value="${esc(p.url)}"></label><label class="field"><span>所属比赛 <small>可选</small></span><select name="contest_id" id="editor-contest">${contestSelect(p.contest_id)}</select></label><div class="field full" id="contest-extra">${additionalContests(p.contest_id,contestIds(p).slice(1))}</div>${studyFields(p)}</div><div class="editor-toolbar"><div class="editor-title"><span aria-hidden="true">{ }</span><strong>源代码</strong><select name="language" id="editor-language" aria-label="代码语言">${Object.entries(languages).map(([k,v])=>option(k,v,p.language)).join('')}</select></div><div class="actions">${editorShortcutHints()}<button type="button" class="btn small" data-copy-code>复制代码</button></div></div><div class="code-editor"><div class="gutter" aria-hidden="true"><div id="line-numbers"></div></div><div class="code-stage"><div class="code-selection-band" id="code-selection-band" aria-hidden="true"></div><pre aria-hidden="true" id="highlight-pre"><code id="highlight-code"></code></pre><textarea name="code" id="code-input" aria-label="代码编辑器" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off"></textarea></div></div><div class="editor-status"><span id="save-state" class="save-state saved">${p.id?editorSavedLabel:'尚未保存'}</span><span id="cursor-status">第 1 行，第 1 列</span><span id="code-file-type">UTF-8 · ${esc(extensions[p.language]||'.txt')}</span></div></form><div class="below-editor"><span>${!localStudy?demoSaveNotice:p.id?`文件：${esc(p.code_path || '')} · 最近修改 ${time(p.updated_at)}`:'代码保存在设置中的数据目录下的 codes 文件夹中。'}</span><div class="actions">${p.id&&p.contest_id?'<button class="btn small" data-unlink-contest>取消比赛关联</button>':''}${!localStudy&&p.id&&p.algorithm_id?'<button class="btn small" data-unlink-algorithm>取消算法关联</button>':''}${p.id?'<button class="btn small danger" data-delete-problem>删除题目</button>':''}</div></div>`+cphTestPanel(p);
    $('.cph-head-actions').insertAdjacentHTML('beforeend',`<button type="button" class="btn small" data-practice-problem ${p.id?'':'disabled'} title="用全部已保存的用例重新练习，不带入原题代码">带用例去试跑${icon('arrow')}</button>`);
    renderCphCaseTabs();
    bindPlatformPicker(main);
    $('#code-input').value=p.code||'';
    bindSolutions(p);
    if(localStudy)$('#editor-mistake-note').value=p.mistake_note||'';
    state.editor.initial=JSON.stringify(readProblemForm());
    highlightCode(); updateCursor();
    const importInput=$('#cph-import-file');
    if(importInput)importInput.addEventListener('change',()=>importCphFile(importInput.files?.[0]));
    attachProblemRecovery(p);
  }
  function attachProblemRecovery(p) {
    if(!localStudy || !p.id || p.standalone)return;
    window.problemDraftRecovery?.open(p,{
      capture:()=>{commitCphFields();captureSolution();const [primary,...solutions]=state.editor.copies;return {...primary,solutions,note:$('#editor-mistake-note').value,tests:state.editor.tests};},
      restore:(draft,latest)=>{
        if(latest)problemEditor(latest);
        const editor=state.editor;
        editor.copies=solutionCopies({...editor.entity,...draft});displaySolution(0);
        $('#editor-mistake-note').value=draft.note;
        state.editor.tests=normalizeCphTests(draft.tests); state.cph.active=0;
        renderCphCaseTabs(); highlightCode(); updateCursor(); updateSaveState(); updateCphResultFreshness();
      }
    });
  }
  function readProblemForm() {
    const form=$('#problem-form'); if(!form)return null;
    const data=new FormData(form);
    const tags=state.editor.tagIds;
    const study=localStudy?{algorithm_id:tags[0]||null,algorithm_ids:[...tags],study_status:data.get('study_status'),mistake_note:data.get('mistake_note')}:{algorithm_id:data.get('algorithm_id')||null};
    captureSolution();
    const [primary,...solutions]=state.editor.copies;
    return {platform:data.get('platform'),number:state.editor.entity.number||'',name:data.get('name'),url:data.get('url'),language:primary.language,contest_id:data.get('contest_id')||null,contest_ids:[data.get('contest_id'),...data.getAll('additional_contest')].filter(Boolean),...study,code:primary.code,solutions:solutions.map(item=>({...item})),code_locked:state.editor.entity.code_locked===true};
  }
  function snippetEditor(p) {
    state.context={};
    const back=`algorithm/${p.algorithm_id}`;
    main.innerHTML=`<a class="back-link" href="#${esc(back)}" data-nav="${esc(back)}">← 返回 ${esc(p.algorithm_name||'算法详情')}</a>`+
      pageHeader(p.id?'代码模板':'添加代码模板',p.id?'修改这份模板不会影响同一算法下的其他代码。':'为当前算法保存一份完整、可复用的代码。',`<button class="btn" data-nav="${esc(back)}">返回</button><button class="btn primary" type="submit" form="snippet-form" id="save-snippet">保存${p.id?'修改':'代码'} <span aria-hidden="true">↵</span></button>`,p.id?'SNIPPET / 代码工作台':'NEW SNIPPET / 新的模板')+
      `<div id="editor-error" class="error-banner" role="alert"></div><form id="snippet-form" class="editor-panel" novalidate><div class="form-grid"><label class="field wide"><span>模板名称</span><input name="title" autocomplete="off" required maxlength="300" placeholder="例如 单点修改 + 区间查询" value="${esc(p.title)}"></label><div class="field"><span>所属算法</span><div class="readonly-value">${esc(p.algorithm_name||'')}</div></div></div><div class="editor-toolbar"><div class="editor-title"><span aria-hidden="true">{ }</span><strong>源代码</strong><select name="language" id="editor-language" aria-label="代码语言">${Object.entries(languages).map(([k,v])=>option(k,v,p.language)).join('')}</select></div><div class="actions">${editorShortcutHints()}<button type="button" class="btn small" data-copy-code>复制代码</button></div></div><div class="code-editor"><div class="gutter" aria-hidden="true"><div id="line-numbers"></div></div><div class="code-stage"><div class="code-selection-band" id="code-selection-band" aria-hidden="true"></div><pre aria-hidden="true" id="highlight-pre"><code id="highlight-code"></code></pre><textarea name="code" id="code-input" aria-label="代码编辑器" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" wrap="off"></textarea></div></div><div class="editor-status"><span id="save-state" class="save-state saved">${p.id?editorSavedLabel:'尚未保存'}</span><span id="cursor-status">第 1 行，第 1 列</span><span id="code-file-type">UTF-8 · ${esc(extensions[p.language]||'.txt')}</span></div></form><div class="below-editor"><span>${!localStudy?demoSaveNotice:p.id?`文件：${esc(p.code_path||'')} · 最近修改 ${time(p.updated_at)}`:'代码将作为独立源文件保存在本地数据目录。'}</span><div class="actions">${p.id?'<button class="btn small danger" data-delete-snippet>删除代码模板</button>':''}</div></div>`;
    $('#code-input').value=p.code||'';
    state.editor={kind:'snippet',entity:{...p},initial:''};state.editor.initial=JSON.stringify(readSnippetForm());
    highlightCode();updateCursor();
  }
  function readSnippetForm() {
    const form=$('#snippet-form');if(!form)return null;
    const data=new FormData(form);return {title:data.get('title'),language:$('#editor-language').value,code:data.get('code'),code_locked:state.editor?.entity?.code_locked===true};
  }
  function clearFieldError(element) {
    const field=element.closest('.field');if(!field)return;
    field.classList.remove('is-invalid');
    field.querySelector('.field-error')?.remove();
    element.removeAttribute('aria-invalid');
    const hint=document.getElementById(`${element.id}-help`);
    if(hint)element.setAttribute('aria-describedby',hint.id);else element.removeAttribute('aria-describedby');
  }
  function validateRequiredFields(form) {
    form.querySelectorAll('.field.is-invalid').forEach(field=>{
      const control=field.querySelector('input,select,textarea');
      if(control)clearFieldError(control);
    });
    for(const element of form.querySelectorAll('[required]')){
      if(String(element.value||'').trim())continue;
      const field=element.closest('.field');
      if(!field)continue;
      const label=field.querySelector(':scope > span')?.childNodes[0]?.textContent?.trim()||element.labels?.[0]?.textContent?.trim()||'此字段';
      const error=document.createElement('span');
      const errorId=`${form.id||'form'}-${element.name||element.id||'field'}-error`;
      error.className='field-error';error.id=errorId;error.textContent=`请填写${label}。`;
      field.classList.add('is-invalid');field.appendChild(error);
      element.setAttribute('aria-invalid','true');element.setAttribute('aria-describedby',errorId);
      element.focus();
      return false;
    }
    return true;
  }
  const keywords=new Set('alignas alignof and asm auto bool break case catch char class const constexpr continue default delete do double else enum explicit export extern false float for friend goto if inline int long mutable namespace new noexcept nullptr operator private protected public register reinterpret_cast return short signed sizeof static static_assert static_cast struct switch template this throw true try typedef typeid typename union unsigned using virtual void volatile wchar_t while include define elif endif pragma import from def lambda pass True False None in is not or as assert async await del except finally global nonlocal raise with yield abstract boolean byte extends final implements instanceof interface native package strictfp super synchronized throws transient var record sealed permits'.split(' '));
  const types=new Set('std string vector map set unordered_map unordered_set pair tuple queue deque stack priority_queue cin cout endl size_t null print range len self list dict input main System String Scanner ArrayList HashMap HashSet List Map Set'.split(' '));
  function highlightSource(code,lang) {
    if(lang==='other') return esc(code)+'\n';
    {
      const python=lang==='python';
      const token=python?/(#[^\n]*|"""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b)/g:/(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|^\s*#[^\n]*|\b\d+(?:\.\d+)?(?:[uUlLfF]+)?\b|\b[A-Za-z_]\w*\b)/gm;
      let result='',last=0,m;
      while((m=token.exec(code))!==null){result+=esc(code.slice(last,m.index));const v=m[0];let type='';if(v.startsWith('//')||v.startsWith('/*')||(python&&v.startsWith('#')))type='comment';else if(/^\s*#/.test(v))type='preprocessor';else if(v[0]==='"'||v[0]==="'")type='string';else if(/^\d/.test(v))type='number';else if(keywords.has(v))type='keyword';else if(types.has(v))type='type';result+=type?`<span class="tok-${type}">${esc(v)}</span>`:esc(v);last=m.index+v.length;}
      return result+esc(code.slice(last))+'\n';
    }
  }
  let editorResizeObserver=null,observedCodeInput=null,renderedLineCount=0,selectionUpdatePending=false;
  let paintedSelection=null;
  function scheduleSelectionUpdate(){
    if(selectionUpdatePending)return;
    selectionUpdatePending=true;
    requestAnimationFrame(()=>{selectionUpdatePending=false;updateSelectionBands();});
  }
  function highlightCode() {
    const area=$('#code-input');if(!area)return;const code=area.value,lang=$('#editor-language')?.value||state.editor?.entity?.language||'cpp';
    applyEditorLock();
    if(observedCodeInput!==area){
      editorResizeObserver?.disconnect();observedCodeInput=area;
      renderedLineCount=0;
      editorResizeObserver=new ResizeObserver(syncScroll);editorResizeObserver.observe(area);
    }
    $('#highlight-code').innerHTML=highlightSource(code,lang);
    const lineCount=code.split('\n').length;
    if(lineCount!==renderedLineCount){$('#line-numbers').textContent=Array.from({length:lineCount},(_,i)=>i+1).join('\n');renderedLineCount=lineCount;}
    syncScroll();updateSaveState();
  }
  function selectionRect(node,offset){
    if(!node)return null;
    const range=document.createRange();range.setStart(node,offset);range.collapse(true);
    const rect=Array.from(range.getClientRects()).find(item=>item.width>0||item.height>0);
    return rect||null;
  }
  function updateSelectionBands(){
    const area=$('#code-input'),stage=area?.closest('.code-stage'),band=$('#code-selection-band');
    if(!area||!stage||!band)return;
    // A native selectionchange can arrive a frame after input or keyup.
    const start=area.selectionStart,end=area.selectionEnd;
    if(paintedSelection?.start===start && paintedSelection.end===end)return;
    paintedSelection={start,end};
    band.querySelectorAll('.code-selection-block').forEach(block=>block.remove());
    stage.classList.add('has-selection-overlay');
    if(start===null||end===null||start===end)return;
    const code=area.value,style=getComputedStyle(area),paddingTop=parseFloat(style.paddingTop)||0,paddingLeft=parseFloat(style.paddingLeft)||0,lineHeight=parseFloat(style.lineHeight)||20;
    const startLine=code.slice(0,start).split('\n').length-1;
    let endLine=code.slice(0,end).split('\n').length-1;
    if(end>start&&code[end-1]==='\n')endLine=Math.max(startLine,endLine-1);
    let measure=band.querySelector('.code-selection-measure');
    if(!measure){
      measure=document.createElement('pre');measure.className='code-selection-measure';
      const text=document.createElement('span');measure.appendChild(text);band.appendChild(measure);
    }
    const text=measure.firstChild;
    if(text.textContent!==code)text.textContent=code;
    const textNode=text.firstChild;
    Object.assign(measure.style,{font:style.font,fontFamily:style.fontFamily,fontSize:style.fontSize,fontWeight:style.fontWeight,fontStyle:style.fontStyle,lineHeight:style.lineHeight,letterSpacing:style.letterSpacing,tabSize:style.tabSize,padding:style.padding,whiteSpace:'pre'});
    const stageRect=stage.getBoundingClientRect(),scaleX=stageRect.width/parseFloat(getComputedStyle(stage).width)||1;
    const viewportLeft=area.offsetLeft,contentLeft=viewportLeft+paddingLeft-area.scrollLeft,contentRight=viewportLeft+area.clientWidth;
    band.style.width=`${area.clientWidth}px`;band.style.height=`${area.clientHeight}px`;
    const endsAfterNewline=code[end-1]==='\n';
    const lineTop=index=>area.offsetTop+paddingTop+index*lineHeight-area.scrollTop;
    const endpointX=offset=>{
      const probe=Math.min(code.length,Math.max(0,offset));
      const rect=selectionRect(textNode,probe);
      return rect?(rect.left-stageRect.left)/scaleX-area.scrollLeft:contentLeft;
    };
    const addBand=(top,left,right,height=lineHeight)=>{
      const safeLeft=Math.max(viewportLeft,Math.min(contentRight,left)),safeRight=Math.max(safeLeft,Math.min(contentRight,right));
      if(safeRight<=safeLeft)return;
      const block=document.createElement('div');block.className='code-selection-block';
      block.style.top=`${top}px`;block.style.left=`${safeLeft}px`;block.style.width=`${safeRight-safeLeft}px`;block.style.height=`${height}px`;
      band.appendChild(block);return block;
    };
    if(startLine===endLine){
      const left=endpointX(start),right=endsAfterNewline?contentRight:endpointX(end);
      addBand(lineTop(startLine),left,right);
      return;
    }
    addBand(lineTop(startLine),endpointX(start),contentRight);
    if(endLine>startLine+1)addBand(lineTop(startLine+1),contentLeft,contentRight,(endLine-startLine-1)*lineHeight);
    addBand(lineTop(endLine),contentLeft,endsAfterNewline?contentRight:endpointX(end));
  }
  function syncScroll(){
    const area=$('#code-input');if(!area)return;
    // Edits, editor switches, scrolling and resizing all invalidate geometry.
    paintedSelection=null;
    const pre=$('#highlight-pre');
    pre.style.width=`${area.clientWidth}px`;pre.style.height=`${area.clientHeight}px`;
    // Use the input's scroll offsets even when the highlight layer has a different scroll range.
    $('#highlight-code').style.transform=`translate(${-area.scrollLeft}px, ${-area.scrollTop}px)`;
    $('#line-numbers').style.transform=`translateY(${-area.scrollTop}px)`;scheduleSelectionUpdate();
  }
  function updateCursor(){const a=$('#code-input');if(!a)return;const before=a.value.slice(0,a.selectionStart).split('\n');$('#cursor-status').textContent=`第 ${before.length} 行，第 ${before[before.length-1].length+1} 列 · ${a.value.length.toLocaleString()} 字符`;}
  function updateSaveState(){
    const status=$('#save-state');if(!status||!state.editor)return;
    const dirty=isDirty(),standalone=state.editor.entity?.standalone;
    status.className=`save-state ${dirty?'dirty':standalone&&!state.editor.hasSavedDraft?'unsaved':'saved'}`;
    status.textContent=dirty?'● 有未保存的修改':(standalone?playgroundStatus():(state.editor.entity.id?'✓ '+editorSavedLabel:'尚未保存'));
    if(standalone)updateCphTestsState(dirty);
  }
  function showEditorError(e){if(localStudy)window.problemDraftRecovery?.flush();const el=$('#editor-error');el.innerHTML=esc(e.message)+(e.existing_id?`<br><button class="text-link" data-open-problem="${esc(e.existing_id)}">打开已有题目 →</button>（当前内容尚未保存）`:'')+(e.status===409&&!e.existing_id?' 请先复制当前代码，再重新打开当前记录查看最新内容。':'');el.scrollIntoView({block:'nearest',behavior:'smooth'});}
  function confirmIndependentCopy(error){
    const dialog=document.createElement('dialog');
    dialog.className='duplicate-dialog';
    dialog.setAttribute('aria-labelledby','duplicate-heading');
    dialog.innerHTML=`<form method="dialog"><div class="modal-body"><h2 id="duplicate-heading">已存在同名或同链接的题目</h2><p>题库中已有「${esc(error.existing_name||'未命名题目')}」${error.existing_platform?'（'+esc(error.existing_platform)+'）':''}。继续创建会新增一条带副本编号的独立记录，代码和用例分别保存。</p></div><div class="modal-actions"><button value="cancel" class="btn" autofocus>取消创建</button><button value="create" class="btn primary">继续创建</button></div></form>`;
    document.body.append(dialog);
    return new Promise(resolve=>{
      dialog.addEventListener('close',()=>{const confirmed=dialog.returnValue==='create';dialog.remove();resolve(confirmed);},{once:true});
      dialog.addEventListener('click',event=>{
        const button=event.target.closest('button[value]');
        if(button){event.preventDefault();event.stopPropagation();dialog.close(button.value);}
      });
      dialog.showModal();
    });
  }
  async function saveProblem(event){
    event?.preventDefault();
    if(state.busy||!state.editor)return false;
    const editor=state.editor,form=$('#problem-form');
    if(!validateRequiredFields(form))return false;
    const data=readProblemForm();
    commitCphFields();
    const tests=editor.tests.map(item=>({input:item.input,output:item.output}));
    const submittedTestState=JSON.stringify(editor.tests.map((item,index)=>({...item,...tests[index]})));
    if(!validateCphTestSizes(tests))return false;
    state.busy=true;
    const button=$('#save-problem');
    button.disabled=true;button.textContent='正在保存…';$('#editor-error').textContent='';
    try{
      const old=editor.entity;
      const endpoint=old.id?'/api/problems/'+encodeURIComponent(old.id):'/api/problems';
      const payload={...data,tests,...(old.id?{version:old.version}:{})};
      let saved;
      try { saved=await api(endpoint,old.id?'PUT':'POST',payload); }
      catch(error){
        if(old.id || error.code!=='duplicate_problem')throw error;
        if(!await confirmIndependentCopy(error))return false;
        saved=await api(endpoint,'POST',{...payload,confirm_duplicate:true});
      }
      editor.entity={...saved.problem};
      mergeSavedProblem(saved.problem);
      let refreshError=null;
      try{await loadState();$('#sync-notice').hidden=true;}catch(error){refreshError=error;showSyncError('题目已保存；列表刷新失败：'+error.message);}
      if(state.editor!==editor)return true;
      if(window.problemDraftRecovery?.saved){
        try{await window.problemDraftRecovery.saved(saved.problem);}catch(error){toast('题目已保存，但本地恢复草稿尚未清理：'+error.message,true);}
      }
      // These are the submitted values. Keystrokes during the request are still unsaved.
      editor.initialTests=submittedTestState;
      editor.initial=JSON.stringify({...data,number:saved.problem.number||''});
      const savedRoute='problem/'+saved.problem.id;
      if(state.route!==savedRoute){
        state.route=savedRoute;
        history.replaceState(history.state,'',location.pathname+location.search+'#'+savedRoute);
      }
      const heading=$('#main h1');
      if(heading)heading.textContent='题目与代码';
      const eyebrow=$('.page-header .eyebrow');
      if(eyebrow)eyebrow.textContent='EDITOR / 代码工作台';
      const back=$('[data-return-problem-list]');
      if(back&&!editor.returnContext){
        const target=saved.problem.contest_id?'contest/'+saved.problem.contest_id:saved.problem.algorithm_id?'algorithm/'+saved.problem.algorithm_id:'problems';
        back.dataset.nav=target;
        back.setAttribute('href','#'+target);
        if(back.matches('.back-link'))back.textContent='← '+(saved.problem.contest_id?'返回所属比赛':saved.problem.algorithm_id?'返回所属算法':'返回全部题目');
      }
      button.disabled=false;button.innerHTML='保存修改 <span aria-hidden="true">↵</span>';
      const saveCases=$('[data-save-cph-tests]');if(saveCases)saveCases.disabled=false;
      $('[data-practice-problem]').disabled=false;
      const runCurrent=$('[data-run-cph-current]'),runAll=$('[data-run-cph-all]');
      if(runCurrent)runCurrent.disabled=false;if(runAll)runAll.disabled=false;
      const below=main.querySelector('.below-editor');
      if(below){
        const detail=below.querySelector(':scope > span');
        if(detail&&localStudy)detail.textContent='文件：'+(saved.problem.code_path||'')+' · 最近修改 '+time(saved.problem.updated_at);
        const actions=below.querySelector('.actions');
        if(actions){
          actions.innerHTML=(saved.problem.contest_id?'<button class="btn small" data-unlink-contest>取消比赛关联</button>':'')+(!localStudy&&saved.problem.algorithm_id?'<button class="btn small" data-unlink-algorithm>取消算法关联</button>':'')+'<button class="btn small danger" data-delete-problem>删除题目</button>';
        }
      }
      applyEditorLock();updateSaveState();updateCphTestsState();updateCphResultFreshness();
      toast(refreshError?'题目已保存，可重试刷新列表，无需重复添加。':(localStudy?'题目、代码与测试用例已保存。':'题目已暂存。'+demoSaveNotice));
      return true;
    }catch(error){
      if(localStudy&&editor.entity.id&&error.code==='version_conflict'&&window.problemDraftRecovery?.conflict){
        try{
          window.problemDraftRecovery.flush();
          const latest=await api('/api/problems/'+encodeURIComponent(editor.entity.id));
          const problem=latest.problem;
          showEditorError(error);
          window.problemDraftRecovery.conflict({problemId:problem.id,latestProblem:problem,latestVersion:problem.version,latestCode:problem.code||'',latestTests:problem.tests||[],latestNote:problem.mistake_note||''});
        }catch(conflictError){showEditorError(conflictError);}
      }else showEditorError(error);
      return false;
    }finally{
      state.busy=false;
      button.disabled=false;button.innerHTML=(editor.entity.id?'保存修改':'保存题目')+' <span aria-hidden="true">↵</span>';
      applyEditorLock();
      updateSaveState();
    }
  }
  async function saveSnippet(event){
    event?.preventDefault();if(state.busy||!state.editor||state.editor.kind!=='snippet')return false;
    const form=$('#snippet-form');if(!validateRequiredFields(form))return false;
    const data=readSnippetForm();
    state.busy=true;form.querySelectorAll('input,select,textarea,button').forEach(el=>{el.disabled=true;});
    const button=$('#save-snippet');button.disabled=true;button.textContent='正在保存…';$('#editor-error').textContent='';
    try{
      const old=state.editor.entity;
      const saved=await api(old.id?`/api/algorithm-snippets/${encodeURIComponent(old.id)}`:`/api/algorithms/${encodeURIComponent(old.algorithm_id)}/snippets`,old.id?'PUT':'POST',{...data,...(old.id?{version:old.version}:{})});
      state.editor.entity={...saved.snippet};
      let refreshError=null;
      try{await loadState();}catch(error){refreshError=error;}
      state.editor=null;state.route=`snippet/${saved.snippet.id}`;navigating=true;location.hash=state.route;setTimeout(()=>{navigating=false;},0);snippetEditor(saved.snippet);
      toast(refreshError?`代码模板已保存；列表刷新失败：${refreshError.message}`:(localStudy?'代码模板已保存到本地。':'代码模板已暂存。'+demoSaveNotice),!!refreshError);
      return true;
    }catch(e){showEditorError(e);return false;}
    finally{state.busy=false;$('#snippet-form')?.querySelectorAll('input,select,textarea,button').forEach(el=>{el.disabled=false;});applyEditorLock();if($('#save-snippet')){$('#save-snippet').disabled=false;$('#save-snippet').innerHTML='保存修改 <span aria-hidden="true">↵</span>';}}
  }
  function saveCurrentEditor(event){if(state.editor?.kind==='snippet')return saveSnippet(event);if(state.editor?.entity?.standalone){event?.preventDefault();return savePlaygroundDraft();}return saveProblem(event);}
  async function copyCode(){const area=$('#code-input');try{await navigator.clipboard.writeText(area.value);toast('代码已复制。');}catch(_){const start=area.selectionStart,end=area.selectionEnd;area.focus();area.select();const ok=document.execCommand('copy');if(ok)area.setSelectionRange(start,end);toast(ok?'代码已复制。':'请按 Ctrl + C 复制选中的代码。',!ok);}}
  async function copyProblemLink(id){
    const problem=state.problems.find(item=>item.id===id);
    const value=copyableURL(problem?.url);
    if(!value){toast('这道题目没有可复制的原题链接。',true);return;}
    await copyAddress(value,'原题');
  }
  async function copyAddress(value,label){
    try{await navigator.clipboard.writeText(value);toast(label+'链接已复制。');}
    catch(_){
      const area=document.createElement('textarea');area.value=value;area.setAttribute('readonly','');area.style.position='fixed';area.style.opacity='0';document.body.append(area);area.select();
      const ok=document.execCommand('copy');area.remove();
      toast(ok?label+'链接已复制。':'无法写入剪贴板，请右键点击链接并选择复制。',!ok);
    }
  }
  function closeModal(){if(state.busy)return;modal.close();modal.innerHTML='';state.preview=null;imagePreview=null;const focus=problemPreviewFocus;problemPreviewFocus=null;if(focus?.isConnected)focus.focus({preventScroll:true});}
  function setModalBusy(busy){state.busy=busy;modal.querySelectorAll('button,input,select,textarea').forEach(el=>{el.disabled=busy;});}
  function dialogHeader(title){return `<div class="modal-header"><h2 id="dialog-title">${esc(title)}</h2><button type="button" class="modal-close" data-close-modal aria-label="关闭">×</button></div>`;}
  function downloadProblemImportSample(){
    const sample={
      problems:[
        {
          platform:'洛谷',
          number:'P3374',
          name:'树状数组 1',
          url:'https://www.luogu.com.cn/problem/P3374',
          language:'cpp',
          contest:'',
          algorithm:'',
          code:'#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    return 0;\n}\n',
          tests:[
            {input:'1\n',output:'1\n'}
          ]
        }
      ]
    };
    const url=URL.createObjectURL(new Blob([JSON.stringify(sample,null,2)],{type:'application/json;charset=utf-8'}));
    const link=document.createElement('a');
    link.href=url;
    link.download='algoarchive-import-template.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),0);
  }
  function openProblemImport(){
    const local=!window.__DEMO_VERSION__;
    let importItems=[], preview=null, fileGeneration=0;
    const fieldNames={platform:'平台',number:'题号',name:'名称',url:'链接',language:'语言',code:'源码',tests:'测试用例',contest_id:'比赛',algorithm_ids:'算法标签',study_status:'学习状态',mistake_note:'错题笔记'};
    const statuses={new:'新增',existing:'已有题目',batch_duplicate:'文件内重复',conflict:'匹配冲突',invalid:'无效记录'};
    const labels={create:'新增',skip:'跳过',update_metadata:'只更新资料（保留源码和用例）'};
    const matchBy={url:'题目链接',number:'同平台题号',reference:'链接备注',merged_url:'合并后的链接',merged_number:'合并后的同平台题号',merged_reference:'合并后的链接备注'};
    modal.innerHTML=`<form id="problem-import-form" novalidate>${dialogHeader('导入题目')}<div class="modal-body"><p>${local?'选择 JSON 文件后先预览，每次最多 200 道题。已有题目默认跳过；手动选择更新时，会先备份当前题库。':'选择 JSON 文件，单次最多导入 200 道题目。测试用例会随题目一起保存。'}</p><div class="import-file-picker"><input type="file" id="problem-import-file" accept=".json,application/json" hidden><button type="button" class="btn" data-choose-import-file>选择 JSON 文件</button><span id="problem-import-file-name">尚未选择文件</span></div><div class="import-format"><code>{ platform, number, name, url, language, code, contest, algorithm, tests }</code><button type="button" class="text-link" data-download-import-sample>下载示例</button></div><div id="problem-import-preview" hidden></div><div id="dialog-error" class="error-text" role="alert"></div></div><div class="modal-actions"><button type="button" class="btn" data-close-modal>取消</button><button type="submit" class="btn primary" disabled>${local?'预览导入':'导入'}</button></div></form>`;
    modal.showModal();
    const form=$('#problem-import-form'), fileInput=$('#problem-import-file'), fileName=$('#problem-import-file-name');
    const panel=$('#problem-import-preview'), submit=form.querySelector('button[type="submit"]');
    const showError=message=>{$('#dialog-error',form).textContent=message;};
    const decisions=()=>Array.from(panel.querySelectorAll('select'),el=>el.value);
    const updateSummary=()=>{
      const choices=decisions(), count=action=>choices.filter(x=>x===action).length;
      $('#problem-import-summary',panel).textContent=`新增 ${count('create')} · 更新 ${count('update')+count('update_metadata')} · 跳过 ${count('skip')}`;
      submit.textContent=count('skip')===choices.length?'确认全部跳过':'确认导入';
    };
    const renderPreview=()=>{
      panel.innerHTML=`<h3>导入预览</h3><p>尚未写入。更新只替换列出的字段；缺失或空白的源码、用例会保留。</p><strong id="problem-import-summary" role="status"></strong><ol class="import-preview-rows">${preview.rows.map((r,i)=>{
        const origin=[r.platform,r.number,r.name].filter(Boolean).join(' · ')||'未命名题目';
        const content=r.changes.filter(k=>k==='code'||k==='tests'), meta=r.changes.filter(k=>!['code','tests','language'].includes(k));
        const actionLabel=a=>a==='update'?(content.length?'按文件更新（含'+content.map(k=>fieldNames[k]).join('、')+'）':'更新资料（保留源码和用例）'):labels[a];
        const replacement=content.length&&r.actions.includes('update')?`<small class="import-overwrite">按文件更新会替换现有${esc(content.map(k=>fieldNames[k]).join('和'))}。</small>`:'';
        const targets=r.matches.map(m=>`<small>命中${esc(m.by.map(k=>matchBy[k]).join('、'))}：${esc([m.platform,m.number,m.name].filter(Boolean).join(' · '))} · ${esc(m.url)}</small>`).join('');
        return `<li><div class="import-preview-line"><strong>${esc(origin)}</strong><span>${esc(statuses[r.status]||r.status)}</span></div>${r.url?`<small>文件链接：${esc(r.url)}</small>`:''}${targets}${r.match_count>r.matches.length?`<small>共有 ${esc(r.match_count)} 条匹配，只显示前五条。</small>`:''}<small>${esc(r.reason)}</small>${meta.length?`<small>资料变更：${esc(meta.map(k=>fieldNames[k]||k).join('、'))}。</small>`:''}${replacement}${r.warnings.map(w=>`<small>${esc(w)}</small>`).join('')}<label>第 ${i+1} 条操作 <select data-import-decision="${i}">${r.actions.map(a=>option(a,actionLabel(a),r.default_action)).join('')}</select></label></li>`;
      }).join('')}</ol>`;
      panel.hidden=false;
      updateSummary();
    };
    panel.addEventListener('change',updateSummary);
    $('[data-choose-import-file]',form).addEventListener('click',()=>fileInput.click());
    $('[data-download-import-sample]',form).addEventListener('click',downloadProblemImportSample);
    fileInput.addEventListener('change',async()=>{
      const generation=++fileGeneration;
      showError('');importItems=[];preview=null;panel.hidden=true;panel.replaceChildren();
      submit.disabled=true;submit.textContent=local?'预览导入':'导入';
      const file=fileInput.files?.[0];
      if(!file)return;
      fileName.textContent=file.name;
      if(file.size>3_500_000){showError('导入文件不能超过 3.5 MB。');return;}
      try{
        const parsed=JSON.parse(await file.text());
        if(generation!==fileGeneration||!form.isConnected)return;
        const items=Array.isArray(parsed)?parsed:parsed?.problems;
        if(!Array.isArray(items)||!items.length)throw new Error('JSON 中没有可导入的题目。');
        if(items.length>200)throw new Error('单次最多导入 200 道题目。');
        if(items.some(item=>!item||typeof item!=='object'||Array.isArray(item)))throw new Error('每道题目都必须是 JSON 对象。');
        importItems=items;fileName.textContent=`${file.name} · ${items.length} 道题目`;
        submit.disabled=false;
      }catch(error){
        if(generation===fileGeneration&&form.isConnected)showError(error instanceof SyntaxError?'JSON 格式不正确。':error.message);
      }
    });
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if(state.busy||!importItems.length)return;
      setModalBusy(true);showError('');
      try{
        const payload={problems:importItems};
        if(local&&!preview){
          preview=await api('/api/problems/import/preview','POST',payload);
          setModalBusy(false);renderPreview();$('select',panel)?.focus();
          return;
        }
        if(local){payload.preview_token=preview.preview_token;payload.decisions=decisions();}
        const result=await api('/api/problems/import','POST',payload);
        const warnings=Array.isArray(result.warnings)?result.warnings:[];
        setModalBusy(false);closeModal();
        const summary=local?`新增 ${result.created}、更新 ${result.updated}、跳过 ${result.skipped} 道。`:`已导入 ${result.count} 道题目。`;
        toast(summary+(result.backup?' 已保存导入前备份。':'')+(warnings.length?` ${warnings.slice(0,3).join(' ')}`:''),warnings.length>0);
        showSyncError(summary+' 正在刷新列表，请勿重复导入。');
        await go('problems',{force:true});
        if(!main.querySelector('[data-retry]'))$('#sync-notice').hidden=true;
      }catch(error){
        setModalBusy(false);
        if(error.code==='import_preview_changed'){preview=null;panel.hidden=true;panel.replaceChildren();submit.textContent='重新预览';}
        if(form.isConnected)showError(error.message);else toast(error.message,true);
      }
    });
  }
  async function openProblemPreview(identifier){
    if(state.busy)return;
    problemPreviewFocus=document.activeElement;
    try{
      const data=await api(`/api/problems/${encodeURIComponent(identifier)}`);
      const problem=data.problem;
      const origin=safeURL(problem.url);
      const originAction=origin==='#'
        ? '<button type="button" class="btn" data-problem-origin-unavailable>原题链接不可用</button>'
        : `<a class="btn" href="${origin}" target="_blank" rel="noopener noreferrer">打开原题 ↗</a>`;
      const copies=solutionCopies(problem);
      modal.innerHTML=`${dialogHeader(problemName(problem))}<div class="modal-body problem-code-preview" data-problem-preview-dialog>
        <div class="preview-toolbar"><div class="preview-meta">${badge(problem.platform)}${localStudy?studyBadge(problem):''}<span data-preview-language></span><span>最近修改 ${time(problem.updated_at)}</span>${problem.code_locked?'<span class="code-lock-status">代码已锁定</span>':''}</div>
        <div class="preview-actions"><button type="button" class="btn small" data-select-preview-code>${icon('document')}全选</button><button type="button" class="btn small" data-copy-preview-code>${icon('copy')}复制代码</button></div></div>
        ${localStudy&&problem.mistake_note?`<div class="study-preview-note"><strong>错题笔记</strong><p>${esc(problem.mistake_note)}</p></div>`:''}
        ${copies.length>1?'<div class="solution-tabs" role="group" aria-label="切换代码方案"></div>':''}<div data-preview-source></div></div>
        <div class="modal-actions"><button type="button" class="btn" data-close-modal>关闭</button>${originAction}</div>`;
      function renderCopy(index,focusActive=false){
        const copy=copies[index], code=copy.code, hasCode=!!code.trim();
        state.preview=hasCode?{code}:null;
        $('.preview-actions',modal).hidden=!hasCode;
        $('[data-preview-language]',modal).textContent=hasCode?(languages[copy.language]||copy.language):'';
        $('[data-preview-source]',modal).innerHTML=hasCode?`<pre class="preview-code" tabindex="0" aria-label="代码预览"><code>${highlightSource(code,copy.language).replace(/\n$/,'')}</code></pre>`:'<div>暂无代码</div>';
        const list=$('.solution-tabs',modal);
        if(list)paintSolutionTabs(list,copies,index,next=>renderCopy(next,true),focusActive);
      }
      renderCopy(0);
      modal.showModal();
      $('.preview-code',modal)?.focus({preventScroll:true});
    }catch(error){
      problemPreviewFocus=null;
      toast(error.message,true);
    }
  }
  function selectPreviewCode(){
    const code=$('.preview-code code',modal);if(!code)return;
    $('.preview-code',modal).focus({preventScroll:true});
    const range=document.createRange();range.selectNodeContents(code);
    const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
  }
  async function copyPreviewCode(){
    if(!state.preview)return;
    try{await navigator.clipboard.writeText(state.preview.code);toast('代码已复制。');}
    catch(_){selectPreviewCode();const ok=document.execCommand('copy');toast(ok?'代码已复制。':'代码已全选，请按 Ctrl+C 复制。',!ok);}
  }
  const formatBytes = value => {
    const bytes = Number(value) || 0;
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
    return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GiB`;
  };
  function settingsTabButton(id,label){
    return `<button type="button" class="settings-tab" data-settings-tab="${id}">${esc(label)}</button>`;
  }
  const settingsTabs=new Set(['profile','art','browser','compiler','data','about']);
  function parseSettingsHash(hash=location.hash){
    const match=String(hash).replace(/^#/,'').match(/^settings(?:\/([^?]*))?(?:\?(.*))?$/);
    if(!match)return null;
    const tab=match[1]||'profile';
    const params=new URLSearchParams(match[2]||'');
    return {tab:settingsTabs.has(tab)?tab:'profile',focus:tab==='about'&&params.get('focus')==='shortcuts'?'shortcuts':'',route:`settings/${settingsTabs.has(tab)?tab:'profile'}${tab==='about'&&params.get('focus')==='shortcuts'?'?focus=shortcuts':''}`};
  }
  function settingsURL(tab,focus=''){
    return `#settings/${tab}${tab==='about'&&focus==='shortcuts'?'?focus=shortcuts':''}`;
  }
  function setSettingsHash(tab,focus='',newEntry=false){
    const hash=settingsURL(tab,focus);
    if(location.hash===hash)return false;
    if(newEntry){
      settingsBaseHash=location.hash||'#home';settingsHistoryDepth=1;
      history.pushState({...history.state,algoSettingsEntry:true,algoSettingsBaseHash:settingsBaseHash,algoSettingsDepth:settingsHistoryDepth},'',hash);
    }else if(parseSettingsHash()){
      const depth=Number(history.state?.algoSettingsDepth)||0;
      settingsHistoryDepth=depth;
      if(depth>0){settingsHistoryDepth=depth+1;history.pushState({...history.state,algoSettingsEntry:true,algoSettingsBaseHash:history.state?.algoSettingsBaseHash||settingsBaseHash,algoSettingsDepth:settingsHistoryDepth},'',hash);}
      else history.replaceState({...history.state,algoSettingsEntry:true,algoSettingsBaseHash:history.state?.algoSettingsBaseHash||settingsBaseHash,algoSettingsDepth:0},'',hash);
    }else history.pushState({...history.state,algoSettingsEntry:true,algoSettingsBaseHash:settingsBaseHash,algoSettingsDepth:settingsHistoryDepth},'',hash);
    settingsRoute=hash;
    return true;
  }
  function focusSettingsAnchor(name){
    if(name!=='shortcuts'||!modal.open)return;
    const target=modal.querySelector('[data-settings-anchor="shortcuts"]');
    if(!target)return;
    clearTimeout(settingsFocusTimer);
    const reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({behavior:reduceMotion?'auto':'smooth',block:'center'});
    target.focus({preventScroll:true});
    target.classList.remove('settings-focus-highlight');
    void target.offsetWidth;
    target.classList.add('settings-focus-highlight');
    settingsFocusTimer=setTimeout(()=>target.classList.remove('settings-focus-highlight'),2200);
  }
  function closeSettings(){
    if(!settingsOpen){closeModal();return;}
    if(state.busy)return;
    if(settingsHistoryDepth>0){history.go(-settingsHistoryDepth);return;}
    settingsOpen=false;settingsReady=false;settingsRoute='';settingsOpenGeneration++;
    const hash=settingsBaseHash||'#home';
    history.replaceState(history.state,'',location.pathname+location.search+hash);
    closeModal();
  }
  function settingsProfileHTML(){
    const currentAvatar = avatarSource(state.profile?.avatar);
    const initialName = String(state.profile?.name || userName || '本地用户').trim() || '本地用户';
    return `<form id="profile-form" novalidate><p>头像图片保存在本机数据目录的 avatar 文件夹中。</p><div class="profile-editor"><span class="profile-avatar profile-preview" id="profile-preview" data-current-avatar="${esc(currentAvatar)}" aria-hidden="true"></span><div class="profile-upload"><strong>头像</strong><small>支持 PNG、JPEG、WebP，原文件不超过 512 KiB。</small><div class="profile-upload-actions"><button type="button" class="btn small" data-choose-avatar>选择图片</button><button type="button" class="btn small ghost" data-reset-avatar>使用默认头像</button></div><input type="file" id="profile-avatar-file" accept="image/png,image/jpeg,image/webp" hidden></div></div><label class="field profile-name-field"><span>用户名</span><input id="profile-name-input" name="name" required maxlength="50" autocomplete="nickname" value="${esc(initialName)}"></label><div id="settings-error" class="error-text" role="alert"></div><div class="settings-actions"><button type="submit" class="btn primary">保存资料</button></div></form>`;
  }
  function settingsBrowserHTML(){
    const browser=state.settings?.browser||{};
    const mode=browser.mode||'default', windowMode=browser.window_mode||'tab';
    return `<form id="browser-settings-form" novalidate><div class="settings-section-head"><div><h3>启动浏览器</h3><p>首次使用系统默认浏览器；此设置不会修改 Windows 全局默认应用。</p></div></div><label class="field"><span>浏览器</span><select name="mode" id="browser-mode">${option('default','系统默认浏览器',mode)}${option('edge','Microsoft Edge',mode)}${option('chrome','Google Chrome',mode)}${option('firefox','Mozilla Firefox',mode)}${option('custom','自定义可执行文件',mode)}</select></label><label class="field" id="browser-custom-field"><span>自定义浏览器路径 <small>仅接受本机可执行文件</small></span><input name="custom_path" id="browser-custom-path" maxlength="2048" value="${esc(browser.custom_path||'')}" placeholder="C:\\Program Files\\Browser\\browser.exe"></label><label class="field"><span>窗口模式</span><select name="window_mode" id="browser-window-mode">${option('tab','普通标签页',windowMode)}${option('app','独立应用窗口（Chrome / Edge）',windowMode)}</select></label><div id="settings-error" class="error-text" role="alert"></div><div class="settings-actions"><button type="button" class="btn" id="browser-test">测试打开</button><button type="submit" class="btn primary">保存浏览器设置</button></div></form>`;
  }
  function settingsArtHTML(){
    return `<div id="sidebar-art-settings"><h3>侧栏插画</h3><fieldset class="sidebar-art-choices"><legend>内置图片</legend>${sidebarArtImages.map(art=>`<label class="sidebar-art-choice"><img src="${esc(artURL(art.blended))}" alt="" loading="eager"><span><input type="radio" name="image" value="${art.id}"${state.sidebarArt.image===art.id?' checked':''}>${art.label}</span></label>`).join('')}</fieldset><label class="sidebar-art-visibility"><input type="checkbox" id="sidebar-art-hidden"${state.sidebarArt.hidden?' checked':''}>隐藏侧栏插画</label><div class="settings-actions"><button type="button" class="btn" data-reset-sidebar-art>恢复默认</button></div></div>`;
  }
  function bindArtSettings(){
    $('#sidebar-art-settings').addEventListener('change',async()=>{
      const image=$('#sidebar-art-settings input[name="image"]:checked').value;
      const hidden=$('#sidebar-art-hidden').checked;
      await saveSidebarArt({image,hidden});
    });
    $('[data-reset-sidebar-art]').addEventListener('click',()=>saveSidebarArt(defaultSidebarArt()));
    renderSidebarArt();
  }
  function settingsCompilerHTML(){
    const compiler=state.settings?.compiler||{};
    const standard=compiler.standard||'gnu++14';
    const missing=compiler.available?'':`<div class="compiler-missing-banner compact"><div class="compiler-missing-mark" aria-hidden="true">!</div><div><strong>未找到 C++ 编译器</strong><p>请安装或解压完整的 MinGW-w64，然后填写其 <code>bin\\g++.exe</code> 路径。不要只复制单个 g++.exe；它需要同一工具链中的配套程序。</p></div></div>`;
return `<form id="compiler-settings-form" novalidate><div class="settings-section-head"><div><h3>C++ 编译与运行</h3><p>优先使用你设置的 g++；路径留空时从系统 PATH 查找，默认以 GNU++14 编译。</p></div></div><div class="compiler-status ${compiler.available?'ok':'missing'}"><span>${compiler.available?'可用':'未找到'}</span><div><strong>${esc(compiler.version||'没有检测到 g++')}</strong><small>${compiler.auto_detected?'自动检测路径':'自定义路径'} · ${esc(compiler.standard||standard)}</small></div></div>${missing}<label class="field"><span>g++ 可执行文件路径 <small>留空时自动检测</small></span><input name="cpp_path" id="compiler-cpp-path" maxlength="2048" value="${esc(compiler.configured_path||'')}" placeholder="${esc(compiler.path||'D:\\mingw64\\bin\\g++.exe')}"></label><div class="settings-path"><code>${esc(compiler.path||'未找到编译器')}</code><button type="button" class="btn small" data-copy-compiler-path>复制实际路径</button></div><label class="field"><span>C++ 标准</span><select name="standard" id="compiler-standard">${(compiler.standards||['gnu++14']).map(value=>option(value,value,standard)).join('')}</select></label><div id="compiler-diagnostic" class="compiler-diagnostic" aria-live="polite"><strong>尚未运行能力检查</strong><span>检查将对 __int128、multiset 和 unordered_map 进行真实编译运行。</span></div><div id="settings-error" class="error-text" role="alert"></div><div class="settings-actions"><button type="button" class="btn" id="compiler-test">编译能力检查</button><button type="submit" class="btn primary">保存编译器设置</button></div></form>`;
  }
  function settingsDataHTML(){
    const settings=state.settings||{};
    const backups=state.backups||[];
    return `<div class="settings-section"><div class="settings-section-head"><div><h3>数据位置</h3><p>程序目录与数据目录相互独立。迁移前会自动创建完整备份。</p></div></div><div class="settings-path"><code>${esc(settings.data_dir||'')}</code><div class="actions"><button type="button" class="btn small" data-copy-settings-path="data_dir">复制路径</button><button type="button" class="btn small" data-open-data-folder>打开文件夹</button></div></div><label class="field"><span>迁移到新的完整数据目录 <small>必须是绝对路径</small></span><input id="new-data-dir" maxlength="2048" value="${esc(settings.data_dir||'')}" placeholder="D:\\AlgoArchive\\data"></label><div class="settings-hint">迁移成功后程序会退出；重新打开后会使用新目录。已有有效数据的目标目录不会被覆盖。</div><div class="settings-actions"><button type="button" class="btn" id="change-data-dir">迁移数据目录</button></div></div><div class="settings-section"><div class="settings-section-head"><div><h3>完整备份与恢复</h3><p>备份包含 SQLite 数据库、全部题目和算法代码、头像及业务设置。</p></div><button type="button" class="btn primary" id="create-backup">创建完整备份</button></div><label class="field"><span>本机备份</span><select id="backup-select">${backups.length?backups.map(item=>option(item.name,`${item.name} · ${formatBytes(item.size)}`,'')).join(''):option('','暂无备份','')}</select></label><div class="settings-actions wrap"><button type="button" class="btn" id="restore-backup" ${backups.length?'':'disabled'}>恢复所选备份</button><button type="button" class="btn" id="import-backup">导入 ZIP 备份</button><input type="file" id="backup-file" accept=".zip,application/zip" hidden></div><div class="settings-note">恢复前会先备份当前数据；备份无效或恢复失败时不会保留半完成状态。</div></div><div class="settings-section"><div class="settings-section-head"><div><h3>备份位置</h3><p>最多保留最近 20 份应用内创建的备份。</p></div></div><div class="settings-path"><code>${esc(settings.backup_dir||'')}</code><button type="button" class="btn small" data-copy-settings-path="backup_dir">复制路径</button></div></div>`;
  }
  function settingsAboutHTML(){
    const settings=state.settings||{};
    const cph=settings.cph||{};
    return `<div class="settings-section"><div class="settings-section-head"><div><h3>关于与诊断</h3><p>这些信息可用于确认作者、源代码位置并排查启动问题。</p></div></div><dl class="settings-diagnostics"><dt>应用版本</dt><dd>${esc(settings.version||'')}</dd><dt>应用作者</dt><dd>Aqiw</dd><dt>源代码</dt><dd><a href="https://github.com/Aqiw-source/AlgoArchive" target="_blank" rel="noopener noreferrer">GitHub · Aqiw-source/AlgoArchive</a></dd><dt>实际服务地址</dt><dd><code>${esc(settings.address||'')}</code></dd><dt>数据目录</dt><dd><code>${esc(settings.data_dir||'')}</code></dd><dt>配置文件</dt><dd><code>${esc(settings.config_path||'')}</code></dd><dt>数据库版本</dt><dd>${esc(settings.database_schema||'')}</dd><dt>本地日志</dt><dd><code>${esc(settings.log_path||'')}</code></dd></dl><div class="settings-actions wrap"><button type="button" class="btn" data-copy-settings-path="log_path">复制日志路径</button><button type="button" class="btn" data-open-log-folder>打开日志文件夹</button><button type="button" class="btn danger" data-shutdown-app>退出算法档案</button></div></div><div class="settings-section"><div class="settings-section-head"><div><h3>开源许可与第三方声明</h3><p>自有源码采用 MIT 许可证；完整条款见程序目录 LICENSE，详细声明见 DISCLAIMER.md。第三方内容仍适用各自许可。</p><p>本项目是独立的本地整理工具；平台名称、图标与链接仅标识来源，不表示平台官方出品、合作或背书。相关商标和内容归各自权利人所有。</p><h3>CPH 兼容功能</h3><p>运行器由算法档案独立实现，不属于 CPH 官方产品，也不代表上游维护、支持或背书。本地测试通过不等同于在线评测 Accepted。</p></div></div><dl class="settings-diagnostics"><dt>原作者</dt><dd>${esc(cph.author||'Divyanshu Agrawal')}</dd><dt>上游仓库</dt><dd><a href="${esc(cph.repository||'https://github.com/agrawal-d/cph')}" target="_blank" rel="noopener noreferrer">${esc(cph.repository||'https://github.com/agrawal-d/cph')}</a></dd><dt>许可证</dt><dd>${esc(cph.license||'GPL-3.0-or-later')}</dd><dt>参考提交</dt><dd><code>${esc(cph.reference_commit||'')}</code></dd></dl><div class="settings-note">程序目录中的 THIRD_PARTY.txt 与 licenses/CPH-GPL-3.0.txt 保留完整来源和许可证说明。</div></div><div class="settings-section"><div class="settings-note">程序使用普通启动窗口时，也可以关闭该窗口退出。退出会等待进行中的保存完成并释放数据锁。</div></div>`;
  }
  function shortcutSettingsHTML(){
    if(!localStudy){
      return `<div class="settings-section" data-settings-anchor="shortcuts" tabindex="-1"><div class="settings-section-head"><div><h3>Windows 快捷方式</h3><p>桌面和开始菜单快捷方式只能由 Windows 本地版创建。在线演示不会探测本机服务或调用系统接口。</p></div></div><div class="settings-note" role="note">你可以继续阅读创建方法；下载并运行本地版后，再到「设置 → 关于与诊断 → 快捷方式」操作。</div><div class="settings-actions"><a class="btn primary" href="https://github.com/Aqiw-source/AlgoArchive/releases/latest" target="_blank" rel="noopener noreferrer">下载 Windows 本地版</a></div></div>`;
    }
    return `<div class="settings-section" data-settings-anchor="shortcuts" tabindex="-1"><div class="settings-section-head"><div><h3>快捷方式</h3><p>普通启动不会创建或恢复快捷方式。需要时可在这里明确创建桌面和开始菜单入口。</p></div><button type="button" class="btn" id="create-desktop-shortcut">创建快捷方式</button></div><div id="shortcut-settings-status" class="settings-hint" aria-live="polite">创建后可从桌面或开始菜单直接启动当前程序；固定到开始屏幕需在系统中手动完成。</div></div>`;
  }
  function showSettingsTab(tab='profile'){
    const safeTab=['profile','art','browser','compiler','data','about'].includes(tab)?tab:'profile';
    modal.querySelectorAll('[data-settings-tab]').forEach(button=>button.classList.toggle('active',button.dataset.settingsTab===safeTab));
    const content=$('#settings-content');
    content.innerHTML=safeTab==='profile'?settingsProfileHTML():safeTab==='art'?settingsArtHTML():safeTab==='browser'?settingsBrowserHTML():safeTab==='compiler'?settingsCompilerHTML():safeTab==='data'?settingsDataHTML():settingsAboutHTML();
    if(safeTab==='about')content.insertAdjacentHTML('beforeend',shortcutSettingsHTML());
    if(safeTab==='profile')bindProfileSettings();
    else if(safeTab==='art')bindArtSettings();
    else if(safeTab==='browser')bindBrowserSettings();
    else if(safeTab==='compiler')bindCompilerSettings();
    else if(safeTab==='data')bindDataSettings();
    else bindAboutSettings();
    if(settingsOpen&&settingsFocus&&safeTab==='about')focusSettingsAnchor(settingsFocus);
  }
  async function openSettings(tab='profile',{focus='',syncURL=true,initial=false}={}){
    if(state.busy)return;
    if(!settingsTabs.has(tab))tab='profile';
    focus=tab==='about'&&focus==='shortcuts'?'shortcuts':'';
    if(settingsOpen){
      if(syncURL)setSettingsHash(tab,focus);
      settingsFocus=focus;settingsRoute=location.hash;
      if(settingsReady)showSettingsTab(tab);
      return;
    }
    settingsOpen=true;settingsReady=false;settingsFocus=focus;
    settingsBaseHash=history.state?.algoSettingsBaseHash||(initial?'#home':location.hash||'#home');
    if(initial){settingsHistoryDepth=Number(history.state?.algoSettingsDepth)||0;settingsRoute=location.hash;}
    else if(syncURL)setSettingsHash(tab,focus,true);
    else {settingsHistoryDepth=Number(history.state?.algoSettingsDepth)||0;settingsRoute=location.hash;}
    const generation=++settingsOpenGeneration;
    const artRevision=sidebarArtRevision,artRead=++sidebarArtReadGeneration;
    try{
      const [settingsResult,backupResult]=await Promise.all([api('/api/settings'),api('/api/backups')]);
      if(generation!==settingsOpenGeneration||!settingsOpen)return;
      const currentSettings=parseSettingsHash();
      if(!currentSettings)return;
      tab=currentSettings.tab;settingsFocus=currentSettings.focus;settingsRoute=location.hash;
      state.settings=settingsResult.settings;state.backups=backupResult.backups||[];
      acceptSidebarArt(state.settings.sidebar_art,artRevision,artRead);
      state.settings.sidebar_art=state.sidebarArt;renderSidebarArt();
      modal.innerHTML=`${dialogHeader('设置')}<div class="settings-shell"><nav class="settings-tabs" aria-label="设置分类">${settingsTabButton('profile','个人资料')}${settingsTabButton('art','侧栏插画')}${settingsTabButton('browser','启动与浏览器')}${settingsTabButton('compiler','编译与运行')}${settingsTabButton('data','数据管理')}${settingsTabButton('about','关于与诊断')}</nav><div id="settings-content" class="settings-content"></div></div>`;
      modal.showModal();
      settingsReady=true;
      $('.settings-tabs',modal).addEventListener('click',event=>{
        const button=event.target.closest('[data-settings-tab]');
        if(button)openSettings(button.dataset.settingsTab);
      });
      showSettingsTab(tab);
    }catch(error){if(generation===settingsOpenGeneration){settingsOpen=false;settingsReady=false;settingsRoute='';toast(error.message,true);}}
  }
  function bindProfileSettings(){
    const currentAvatar=avatarSource(state.profile?.avatar);
    let pendingAvatar=null,previewAvatar=currentAvatar;
    const preview=$('#profile-preview'), nameInput=$('#profile-name-input'), fileInput=$('#profile-avatar-file'), error=$('#settings-error');
    const syncPreview=()=>paintAvatar(preview,previewAvatar);
    const showError=message=>{error.textContent=message;};
    syncPreview();
    nameInput.addEventListener('input',()=>{showError('');syncPreview();});
    $('[data-choose-avatar]',modal).addEventListener('click',()=>fileInput.click());
    $('[data-reset-avatar]',modal).addEventListener('click',()=>{pendingAvatar='';previewAvatar='';showError('');syncPreview();});
    fileInput.addEventListener('change',()=>{
      const file=fileInput.files?.[0];fileInput.value='';if(!file)return;
      if(!['image/png','image/jpeg','image/webp'].includes(file.type)){showError('请选择 PNG、JPEG 或 WebP 图片。');return;}
      if(file.size>512*1024){showError('头像图片不能超过 512 KiB。');return;}
      const reader=new FileReader();
      reader.onload=()=>{
        if(!validAvatarData(reader.result)){showError('无法读取这张图片，请换一张重试。');return;}
        pendingAvatar=reader.result;previewAvatar=reader.result;showError('');syncPreview();
      };
      reader.onerror=()=>showError('无法读取这张图片，请换一张重试。');
      reader.readAsDataURL(file);
    });
    $('#profile-form').addEventListener('submit',async event=>{
      event.preventDefault();if(state.busy)return;
      if(!validateRequiredFields(event.target))return;
      const name=nameInput.value.trim();
      setModalBusy(true);error.textContent='';
      try{
        const payload={name};if(pendingAvatar!==null)payload.avatar=pendingAvatar;
        const result=await api('/api/profile','PUT',payload);
        state.profile=result.profile;renderProfile(state.profile);setModalBusy(false);closeModal();toast('头像和用户名已保存。');
      }catch(e){setModalBusy(false);error.textContent=e.message;}
    });
  }
  function readBrowserSettingsForm(){
    const form=$('#browser-settings-form');
    if(!form)return null;
    return {mode:form.elements.mode.value,window_mode:form.elements.window_mode.value,custom_path:form.elements.custom_path.value.trim()};
  }
  function syncBrowserCustomField(){
    const mode=$('#browser-mode')?.value;
    const field=$('#browser-custom-field');
    if(field)field.hidden=mode!=='custom';
  }
  function bindBrowserSettings(){
    syncBrowserCustomField();
    $('#browser-mode').addEventListener('change',syncBrowserCustomField);
    $('#browser-test').addEventListener('click',async()=>{
      if(state.busy)return;
      setModalBusy(true);
      try{const result=await api('/api/settings/browser/test','POST',readBrowserSettingsForm());setModalBusy(false);toast(result.launch.message,!result.launch.ok);}
      catch(error){setModalBusy(false);const target=$('#settings-error');if(target)target.textContent=error.message;}
    });
    $('#browser-settings-form').addEventListener('submit',async event=>{
      event.preventDefault();if(state.busy)return;setModalBusy(true);
      try{const result=await api('/api/settings/browser','PUT',readBrowserSettingsForm());state.settings.browser=result.browser;setModalBusy(false);toast('浏览器设置已保存。');}
      catch(error){setModalBusy(false);const target=$('#settings-error');if(target)target.textContent=error.message;}
    });
  }
  function bindShortcutSettings(){
    $('#create-desktop-shortcut')?.addEventListener('click',async()=>{
      if(state.busy)return;
      const target=$('#shortcut-settings-status');
      setModalBusy(true);
      if(target)target.textContent='正在创建快捷方式…';
      try{
        const result=await api('/api/settings/desktop-shortcut','POST',{});
        setModalBusy(false);
        if(target)target.textContent=result.message||'快捷方式已创建。';
        toast(result.message||'快捷方式已创建。');
      }catch(error){
        setModalBusy(false);
        if(target)target.textContent=error.message;
        toast(error.message,true);
      }
    });
  }
  function readCompilerSettingsForm(){
    const form=$('#compiler-settings-form');
    if(!form)return null;
    return {cpp_path:form.elements.cpp_path.value.trim(),standard:form.elements.standard.value};
  }
  function bindCompilerSettings(){
    $('[data-copy-compiler-path]')?.addEventListener('click',async()=>{
      try{await navigator.clipboard.writeText(state.settings?.compiler?.path||'');toast('编译器路径已复制。');}
      catch(_){toast('无法写入剪贴板。',true);}
    });
    $('#compiler-test')?.addEventListener('click',async()=>{
      if(state.busy)return;
      setModalBusy(true);
      const target=$('#compiler-diagnostic');
      if(target)target.innerHTML='<strong>正在编译能力检查…</strong><span>临时程序会依次验证 __int128、multiset 和 unordered_map。</span>';
      try{
        const result=await api('/api/settings/compiler/test','POST',readCompilerSettingsForm());
        setModalBusy(false);
        const diagnostic=result.diagnostic||{};
        if(target)target.className=`compiler-diagnostic ${diagnostic.ok?'ok':'error'}`;
        if(target){
          const checks=diagnostic.checks||{};
          const run=diagnostic.result||{};
          const checkNames=['__int128','multiset','unordered_map'];
          const allChecksPassed=checkNames.every(name=>checks[name]===true);
          const checkSummary=allChecksPassed?checkNames.map(name=>`${name} ✓`).join(' · '):'联合检查未通过，服务未返回可归因到单项的结果';
          const failedCase=run.cases?.find(test=>test.status!=='passed');
          const compileDetail=run.compile?.stderr;
          const caseDetail=failedCase?.stderr||failedCase?.stdout||(failedCase?.status==='wrong_answer'?`预期输出：\n${failedCase.expected||''}\n实际输出：\n${failedCase.stdout||''}`:'');
          const detail=compileDetail||caseDetail;
          const failureLabel=failedCase?`第 ${failedCase.ordinal||'?'} 组运行状态：${failedCase.status}`:`编译状态：${run.compile?.status||'未返回'}`;
          const failure=diagnostic.ok?'':`<pre>${esc(detail||`${failureLabel}。请检查 g++ 路径、C++ 标准与工具链文件。`)}</pre>`;
          target.innerHTML=`<strong>${diagnostic.ok?'三项能力检查通过':'能力检查未通过'}</strong><span>${esc(diagnostic.standard||'C++ 标准未知')} · ${checkSummary}</span>${failure}`;
        }
        toast(diagnostic.ok?'编译器能力检查通过。':'编译器能力检查未通过。',!diagnostic.ok);
      }catch(error){
        setModalBusy(false);
        if(target){target.className='compiler-diagnostic error';target.innerHTML=`<strong>能力检查未通过</strong><span>${esc(error.message)}</span>`;}
        toast(error.message,true);
      }
    });
    $('#compiler-settings-form')?.addEventListener('submit',async event=>{
      event.preventDefault();if(state.busy)return;setModalBusy(true);
      try{
        const result=await api('/api/settings/compiler','PUT',readCompilerSettingsForm());
        state.settings.compiler=result.compiler;setModalBusy(false);showSettingsTab('compiler');toast('编译器设置已保存。');
      }catch(error){setModalBusy(false);const target=$('#settings-error');if(target)target.textContent=error.message;}
    });
  }
  async function refreshBackups(){
    const result=await api('/api/backups');state.backups=result.backups||[];
    showSettingsTab('data');
  }
  async function uploadBackupFile(file){
    if(!file)return;
    if(!file.name.toLocaleLowerCase().endsWith('.zip'))throw new Error('请选择 ZIP 备份文件。');
    if(file.size>512*1024*1024)throw new Error('备份文件不能超过 512 MiB。');
    const response=await fetch('/api/backups/upload',{method:'POST',headers:{'X-CSRF-Token':csrf,'Content-Type':'application/zip','X-Backup-Filename':encodeURIComponent(file.name)},body:file});
    let data;try{data=await response.json();}catch(_){throw new Error('备份上传返回了无效内容。');}
    if(!response.ok)throw new Error(data.error||'备份导入失败。');
    return data.backup;
  }
  function bindDataSettings(){
    modal.querySelectorAll('[data-copy-settings-path]').forEach(button=>button.addEventListener('click',async()=>{
      const value=state.settings?.[button.dataset.copySettingsPath]||'';
      try{await navigator.clipboard.writeText(value);toast('路径已复制。');}catch(_){toast('无法写入剪贴板，请手动选择路径复制。',true);}
    }));
    $('[data-open-data-folder]')?.addEventListener('click',async()=>{try{await api('/api/open-data-folder','POST',{});}catch(error){toast(error.message,true);}});
    $('#change-data-dir')?.addEventListener('click',async()=>{
      const target=$('#new-data-dir').value.trim();
      if(!target){toast('请填写新的数据目录。',true);return;}
      if(!window.confirm('迁移成功后程序会退出，重新打开时使用新目录。确定继续吗？'))return;
      setModalBusy(true);
      try{const result=await api('/api/data-directory','POST',{data_dir:target});setModalBusy(false);$('#settings-content').innerHTML=`<div class="settings-complete"><h3>数据迁移完成</h3><p>${esc(result.message)}</p><code>${esc(result.new_data_dir)}</code></div>`;toast('数据已迁移，请重新打开程序。');}
      catch(error){setModalBusy(false);toast(error.message,true);}
    });
    $('#create-backup')?.addEventListener('click',async()=>{
      if(state.busy)return;setModalBusy(true);
      try{const result=await api('/api/backups/create','POST',{});setModalBusy(false);toast(`备份已创建：${result.backup.name}`);await refreshBackups();}
      catch(error){setModalBusy(false);toast(error.message,true);}
    });
    $('#restore-backup')?.addEventListener('click',async()=>{
      const select=$('#backup-select');if(!select?.value)return;
      if(!window.confirm('恢复备份会覆盖当前数据。程序会先备份当前数据，确定继续吗？'))return;
      setModalBusy(true);
      try{const result=await api('/api/backups/restore','POST',{name:select.value,confirmed:true});setModalBusy(false);closeModal();toast('备份已恢复。');await loadState();await renderRoute(state.route);}
      catch(error){setModalBusy(false);toast(error.message,true);}
    });
    const fileInput=$('#backup-file');
    $('#import-backup')?.addEventListener('click',()=>fileInput?.click());
    fileInput?.addEventListener('change',async()=>{
      const file=fileInput.files?.[0];fileInput.value='';if(!file)return;
      setModalBusy(true);
      try{const backup=await uploadBackupFile(file);setModalBusy(false);toast(`备份已导入：${backup.name}`);await refreshBackups();}
      catch(error){setModalBusy(false);toast(error.message,true);}
    });
  }
  function bindAboutSettings(){
    modal.querySelectorAll('[data-copy-settings-path]').forEach(button=>button.addEventListener('click',async()=>{
      try{await navigator.clipboard.writeText(state.settings?.[button.dataset.copySettingsPath]||'');toast('路径已复制。');}catch(_){toast('无法写入剪贴板。',true);}
    }));
    $('[data-open-log-folder]')?.addEventListener('click',async()=>{try{await api('/api/open-log-folder','POST',{});}catch(error){toast(error.message,true);}});
    $('[data-shutdown-app]')?.addEventListener('click',async()=>{
      if(!window.confirm('确定退出算法档案吗？'))return;
      try{await api('/api/shutdown','POST',{});setModalBusy(false);$('#settings-content').innerHTML='<div class="settings-complete"><h3>程序已退出</h3><p>可以关闭这个页面，需要时重新打开算法档案。</p></div>';}
      catch(error){toast(error.message,true);}
    });
    bindShortcutSettings();
  }
  function openContestForm(id='', platform=''){
    const c=state.contests.find(c=>c.id===id)||{platform:platform||'codeforces',title:'',url:''};
    modal.innerHTML=`<form id="contest-form" class="contest-form" autocomplete="off" novalidate>${dialogHeader(id?'编辑比赛':'新建比赛')}<div class="modal-body contest-form-body"><p class="form-intro">保存比赛信息，之后可以逐题加入代码。</p><div class="contest-form-grid">${platformInputHTML('contest-form-platform',c.platform)}<label class="field"><span>比赛标题</span><input name="title" autocomplete="off" required maxlength="300" placeholder="例如 Codeforces Round 1000" value="${esc(c.title)}"></label><label class="field full"><span>比赛链接 <small>也可以先填写备注</small></span><input name="url" type="text" autocomplete="off" required maxlength="2048" placeholder="粘贴比赛页面链接，或填写“链接稍后补充”" value="${esc(c.url)}"></label><div id="dialog-error" class="error-text" role="alert"></div></div></div><div class="modal-actions"><button type="button" class="btn" data-close-modal>取消</button><button type="submit" class="btn primary">${id?'保存修改':'创建比赛'}</button></div></form>`;
    bindPlatformPicker(modal);
    modal.showModal();$('#contest-form').addEventListener('submit',async event=>{event.preventDefault();if(state.busy)return;if(!validateRequiredFields(event.target))return;const f=new FormData(event.target);setModalBusy(true);try{const result=await api(id?`/api/contests/${encodeURIComponent(id)}`:'/api/contests',id?'PUT':'POST',{platform:f.get('platform'),title:f.get('title'),url:f.get('url'),...(id?{version:c.version}:{})});setModalBusy(false);closeModal();toast(id?'比赛信息已更新。':'比赛已创建，可以开始添加题目。');await go(`contest/${result.contest.id}`,{force:true});}catch(e){setModalBusy(false);const err=$('#dialog-error');if(err)err.textContent=e.message;else toast(e.message,true);}});
  }
  function algorithmLinkRow(link={}){
    return `<div class="link-row"><input data-link-title maxlength="300" placeholder="链接名称（可选）" value="${esc(link.title||'')}"><input data-link-url type="url" maxlength="2048" placeholder="https://…" value="${esc(link.url||'')}"><button type="button" class="icon-text danger-text" data-remove-algorithm-link aria-label="移除这条链接">移除</button></div>`;
  }
  function addAlgorithmLinkRow(){
    const list=$('#algorithm-link-rows');if(!list)return;
    list.insertAdjacentHTML('beforeend',algorithmLinkRow());
    list.lastElementChild?.querySelector('[data-link-title]')?.focus();
  }
  function openAlgorithmForm(id=''){
    const algorithm=state.algorithms.find(item=>item.id===id)||{name:'',category:'',description:'',links:[]};
    const rows=algorithm.links.length?algorithm.links.map(link=>algorithmLinkRow(link)).join(''):algorithmLinkRow();
    modal.innerHTML=`<form id="algorithm-form" novalidate>${dialogHeader(id?'编辑算法':'新建算法')}<div class="modal-body"><p>算法下可以关联多道题目，并保存多份代码模板和多个参考资料。</p><label class="field"><span>算法名称</span><input name="name" autocomplete="off" required maxlength="200" placeholder="例如 树状数组" value="${esc(algorithm.name)}"></label><label class="field"><span>分类 <small>可选</small></span><input name="category" maxlength="100" placeholder="例如 数据结构" value="${esc(algorithm.category)}"></label><label class="field"><span>算法说明 <small>可选</small></span><textarea name="description" maxlength="10000" rows="4" placeholder="记录适用范围、复杂度或学习摘要">${esc(algorithm.description)}</textarea></label><div class="link-editor"><div class="link-editor-head"><strong>参考链接</strong><button type="button" class="text-link" data-add-algorithm-link>+ 添加链接</button></div><div id="algorithm-link-rows">${rows}</div></div><div id="dialog-error" class="error-text" role="alert"></div></div><div class="modal-actions"><button type="button" class="btn" data-close-modal>取消</button><button type="submit" class="btn primary">${id?'保存修改':'创建算法'}</button></div></form>`;
    modal.showModal();
    $('#algorithm-form').addEventListener('submit',async event=>{
      event.preventDefault();if(state.busy)return;
      if(!validateRequiredFields(event.target))return;
      const f=new FormData(event.target);
      const links=[];
      for(const row of modal.querySelectorAll('.link-row')){
        const title=row.querySelector('[data-link-title]').value.trim();
        const url=row.querySelector('[data-link-url]').value.trim();
        if(title&&!url){$('#dialog-error').textContent='填写链接名称时，也必须填写 URL。';return;}
        if(url)links.push({title,url});
      }
      setModalBusy(true);
      try{
        const payload={name:f.get('name'),category:f.get('category'),description:f.get('description'),links,...(id?{version:algorithm.version}:{})};
        const result=await api(id?`/api/algorithms/${encodeURIComponent(id)}`:'/api/algorithms',id?'PUT':'POST',payload);
        setModalBusy(false);closeModal();toast(id?'算法信息已更新。':'算法已创建，可以添加题目和代码模板。');await go(`algorithm/${result.algorithm.id}`,{force:true});
      }catch(e){setModalBusy(false);const err=$('#dialog-error');if(err)err.textContent=e.message;else toast(e.message,true);}
    });
  }
  function deleteAlgorithm(id){
    const algorithm=state.algorithms.find(item=>item.id===id);if(!algorithm)return;
    const problemCount=state.problems.filter(problem=>problemAlgorithmIds(problem).includes(id)).length;
    modal.innerHTML=`<form id="delete-algorithm-form">${dialogHeader('删除算法')}<div class="modal-body"><p>确定删除「${esc(algorithm.name)}」吗？</p><div class="danger-note">将永久删除该算法、${algorithm.links.length} 个参考链接、${algorithm.snippets.length} 份代码模板及对应源码文件。${problemCount} 道题目会保留在全部题目中，但取消与本算法的关联。此操作无法撤销。</div><div id="dialog-error" class="error-text" role="alert"></div></div><div class="modal-actions"><button type="button" class="btn" data-close-modal>保留算法</button><button type="submit" class="btn danger">删除算法及全部代码</button></div></form>`;
    modal.showModal();$('#delete-algorithm-form').addEventListener('submit',async e=>{e.preventDefault();if(state.busy)return;setModalBusy(true);try{await api(`/api/algorithms/${encodeURIComponent(id)}`,'DELETE',{version:algorithm.version,confirmed:true});setModalBusy(false);closeModal();toast('算法、链接和代码已删除。');await go('algorithms',{force:true});}catch(err){setModalBusy(false);const el=$('#dialog-error');if(el)el.textContent=err.message;else toast(err.message,true);}});
  }
  function deleteSnippet(){
    const snippet=state.editor?.kind==='snippet'?state.editor.entity:null;if(!snippet?.id)return;
    modal.innerHTML=`<form id="delete-snippet-form">${dialogHeader('删除代码模板')}<div class="modal-body"><p>确定删除「${esc(snippetName(snippet))}」吗？</p><div class="danger-note">模板记录和对应源码文件将被永久删除，所属算法仍会保留。此操作无法撤销。</div><div id="dialog-error" class="error-text" role="alert"></div></div><div class="modal-actions"><button type="button" class="btn" data-close-modal>保留代码</button><button type="submit" class="btn danger">删除代码模板</button></div></form>`;
    modal.showModal();$('#delete-snippet-form').addEventListener('submit',async e=>{e.preventDefault();if(state.busy)return;setModalBusy(true);try{await api(`/api/algorithm-snippets/${encodeURIComponent(snippet.id)}`,'DELETE',{version:snippet.version,confirmed:true});setModalBusy(false);closeModal();toast('代码模板已删除。');await go(`algorithm/${snippet.algorithm_id}`,{force:true});}catch(err){setModalBusy(false);const el=$('#dialog-error');if(el)el.textContent=err.message;else toast(err.message,true);}});
  }
  function deleteContest(id){
    const c=state.contests.find(c=>c.id===id);if(!c)return;const count=state.problems.filter(p=>inContest(p,id)).length;
    modal.innerHTML=`<form id="delete-contest-form">${dialogHeader('删除比赛')}<div class="modal-body"><p>即将删除「${esc(c.title)}」。请选择如何处理比赛下的 ${count} 道题目。</p><label class="choice"><input type="radio" name="mode" value="keep" checked><span>保留题目与代码<small>仅删除比赛，题目将保留在全部题目中并取消关联。</small></span></label><label class="choice"><input type="radio" name="mode" value="delete"><span>同时删除独属本场的题目与代码<small>仍关联其他比赛的题目、源码和用例会保留。</small></span></label><div class="danger-note">此操作无法撤销，请确认已保留需要的代码。</div><div id="dialog-error" class="error-text" role="alert"></div></div><div class="modal-actions"><button type="button" class="btn" data-close-modal>取消</button><button type="submit" class="btn danger">确认删除比赛</button></div></form>`;
    modal.showModal();$('#delete-contest-form').addEventListener('submit',async e=>{e.preventDefault();if(state.busy)return;const keep=new FormData(e.target).get('mode')==='keep';if(!keep&&!window.confirm(`再次确认：将永久删除「${c.title}」及其 ${count} 道题目和对应代码文件。确定继续吗？`))return;setModalBusy(true);try{await api(`/api/contests/${encodeURIComponent(id)}`,'DELETE',{version:c.version,keep_problems:keep,confirmed:true});setModalBusy(false);closeModal();toast(keep?'比赛已删除，题目和代码已保留。':'比赛及其题目、代码已删除。');await go('contests',{force:true});}catch(err){setModalBusy(false);const el=$('#dialog-error');if(el)el.textContent=err.message;else toast(err.message,true);}});
  }
  function deleteProblem(){
    const p=state.editor?.kind==='problem'?state.editor.entity:null;if(!p?.id)return;
    modal.innerHTML=`<form id="delete-problem-form">${dialogHeader('确认删除题目')}<div class="modal-body"><p>确定删除「${esc(problemName(p))}」吗？</p><div class="danger-note">题目记录和对应源代码文件将被永久删除。所属比赛与全部题目中都会移除该题目，此操作无法撤销。</div><div id="dialog-error" class="error-text" role="alert"></div></div><div class="modal-actions"><button type="button" class="btn" data-close-modal>保留题目</button><button type="submit" class="btn danger">删除题目及代码</button></div></form>`;
    modal.showModal();$('#delete-problem-form').addEventListener('submit',async e=>{e.preventDefault();if(state.busy)return;setModalBusy(true);try{await api(`/api/problems/${encodeURIComponent(p.id)}`,'DELETE',{version:p.version,confirmed:true});setModalBusy(false);closeModal();toast('题目及对应代码已删除。');const back=p.contest_id?`contest/${p.contest_id}`:p.algorithm_id?`algorithm/${p.algorithm_id}`:'problems';await go(back,{force:true});}catch(err){setModalBusy(false);const el=$('#dialog-error');if(el)el.textContent=err.message;else toast(err.message,true);}});
  }
  function unlinkContest(){
    if(state.editor?.kind!=='problem')return;$('#editor-contest').value='';refreshContestChoices();updateSaveState();toast('已取消比赛选择。点击「保存修改」后生效，题目和代码会保留。');$('#editor-contest').focus();
  }
  function unlinkAlgorithm(){
    if(state.editor?.kind!=='problem')return;$('#editor-algorithm').value='';updateSaveState();toast('已取消算法选择。点击「保存修改」后生效，题目和代码会保留。');$('#editor-algorithm').focus();
  }
  function codeKeydown(e){
    const a=e.target;if(a.id!=='code-input'||e.isComposing||e.keyCode===229||state.busy)return;
    if(a.readOnly)return;
    if(e.key==='Tab'){
      e.preventDefault();const start=a.selectionStart,end=a.selectionEnd,text=a.value;
      if(e.shiftKey||text.slice(start,end).includes('\n')){const blockStart=text.lastIndexOf('\n',start-1)+1;let blockEnd=end;const block=text.slice(blockStart,blockEnd);let firstRemoved=0,total=0;const replacement=block.split('\n').map((line,i)=>{if(e.shiftKey){const n=(line.match(/^(?: {1,4}|\t)/)||[''])[0].length;if(i===0)firstRemoved=n;total+=n;return line.slice(n);}total+=4;return '    '+line;}).join('\n');a.setRangeText(replacement,blockStart,blockEnd,'preserve');a.setSelectionRange(e.shiftKey?Math.max(blockStart,start-firstRemoved):start+4,e.shiftKey?Math.max(blockStart,end-total):end+total);}
      else a.setRangeText('    ',start,end,'end');a.dispatchEvent(new Event('input',{bubbles:true}));
    } else if(e.key==='Enter') {e.preventDefault();const start=a.selectionStart;const before=a.value.slice(0,start);const line=before.slice(before.lastIndexOf('\n')+1);let indent=(line.match(/^\s*/)||[''])[0];if(/[{:][ \t]*$/.test(line))indent+='    ';a.setRangeText('\n'+indent,a.selectionStart,a.selectionEnd,'end');a.dispatchEvent(new Event('input',{bubbles:true}));}
    requestAnimationFrame(updateCursor);
  }
  const workspaceSidebar=$('.workspace-sidebar');
  workspaceSidebar?.addEventListener('wheel',e=>{
    if(window.matchMedia('(max-width: 720px)').matches||Math.abs(e.deltaY)<=Math.abs(e.deltaX))return;
    const maxScroll=workspaceSidebar.scrollHeight-workspaceSidebar.clientHeight;
    if(maxScroll<=1){e.preventDefault();return;}
    const atTop=workspaceSidebar.scrollTop<=0;
    const atBottom=Math.ceil(workspaceSidebar.scrollTop+workspaceSidebar.clientHeight)>=workspaceSidebar.scrollHeight;
    if((e.deltaY<0&&atTop)||(e.deltaY>0&&atBottom))e.preventDefault();
  },{passive:false});
  // Native HTML drag takes ownership of the mouse wheel in Chromium. Capture the
  // pointer on the grip while leaving normal wheel scrolling to the browser.
  let pointerSort=null;
  function liftSortItem(drag){
    const source=drag.source;
    const rect=source.getBoundingClientRect();
    const copy=source.cloneNode(true);
    const layer=document.createElement('div');
    layer.className='sort-preview';
    layer.setAttribute('aria-hidden','true');
    layer.inert=true;
    for(const el of [copy,...copy.querySelectorAll('*')]){
      el.removeAttribute('id');
      for(const attr of [...el.attributes])if(attr.name.startsWith('data-'))el.removeAttribute(attr.name);
    }
    if(source.tagName==='TR'){
      const table=document.createElement('table');
      table.className=source.closest('table').className;
      table.style.cssText='width:100%;min-width:0;table-layout:fixed;margin:0';
      for(let i=0;i<source.cells.length;i++)copy.cells[i].style.width=source.cells[i].getBoundingClientRect().width+'px';
      table.createTBody().append(copy);layer.append(table);
    }else layer.append(copy);
    layer.style.width=rect.width+'px';
    drag.offsetX=drag.startX-rect.left;drag.offsetY=drag.startY-rect.top;
    document.body.append(layer);drag.layer=layer;
    source.classList.add('is-dragging');
  }
  function markPointerTarget(){
    const drag=pointerSort;
    if(!drag?.moving)return;
    drag.layer.style.transform=`translate3d(${drag.x-drag.offsetX}px,${drag.y-drag.offsetY}px,0)`;
    const target=document.elementFromPoint(drag.x,drag.y)?.closest(drag.selector);
    drag.indicator?.classList.remove('drop-after','drop-before');
    drag.indicator=target && target!==drag.source && target.parentElement===drag.source.parentElement ? target:null;
    if(!drag.indicator)return;
    const rect=target.getBoundingClientRect();
    drag.after=drag.kind ? orderCardDropAfter(target,{clientX:drag.x,clientY:drag.y}) : drag.y>rect.top+rect.height/2;
    target.classList.add(drag.after?'drop-after':'drop-before');
  }
  function stopPointerSort(commit){
    const drag=pointerSort;
    if(!drag)return;
    if(commit)markPointerTarget();
    pointerSort=null;
    queueTableWindow();
    cancelAnimationFrame(drag.frame);
    if(drag.handle.hasPointerCapture(drag.pointer))drag.handle.releasePointerCapture(drag.pointer);
    drag.layer?.remove();
    drag.source.classList.remove('is-dragging');
    drag.indicator?.classList.remove('drop-before','drop-after');
    document.body.classList.remove('problem-dragging','card-dragging');
    if(!commit||!drag.moving||!drag.indicator)return;
    const targetId=drag.kind ? drag.indicator.dataset.orderId : drag.indicator.dataset.algorithmProblemRow;
    const ids=drag.kind ? orderedCardIds(drag.kind) : algorithmProblemIds();
    const from=ids.indexOf(drag.id);
    if(from<0 || !ids.includes(targetId))return;
    ids.splice(from,1);
    const to=ids.indexOf(targetId)+(drag.after?1:0);
    if(to===from)return;
    ids.splice(to,0,drag.id);
    if(drag.kind)saveOrderCardOrder(drag.kind,ids);else saveAlgorithmProblemOrder(ids);
  }
  function scrollWhileSorting(){
    if(!pointerSort?.moving)return;
    if(!pointerSort.source.isConnected){stopPointerSort(false);return;}
    const {y}=pointerSort;
    const top=document.querySelector('.workspace-topbar')?.getBoundingClientRect().bottom||0;
    const distance=y<top+48 ? -Math.min(24,(top+48-y)/3) : Math.min(24,Math.max(0,(y-innerHeight+48)/3));
    if(distance)window.scrollBy(0,distance);
    markPointerTarget();
    pointerSort.frame=requestAnimationFrame(scrollWhileSorting);
  }
  document.addEventListener('pointerdown',e=>{
    const handle=e.target.closest('[data-drag-algorithm-problem],[data-drag-order]');
    if(!handle||state.busy||pointerSort||e.button!==0||!e.isPrimary)return;
    const kind=handle.dataset.dragOrder;
    const selector=kind ? `[data-order-card="${kind}"]` : '[data-algorithm-problem-row]';
    const source=handle.closest(selector);
    if(!source)return;
    pointerSort={handle,kind,source,selector,pointer:e.pointerId,id:handle.dataset.dragAlgorithmProblem||handle.dataset.orderId,x:e.clientX,y:e.clientY,startY:e.clientY,startX:e.clientX};
    handle.setPointerCapture(e.pointerId);
  });
  document.addEventListener('pointermove',e=>{
    if(!pointerSort||e.pointerId!==pointerSort.pointer)return;
    const drag=pointerSort;
    drag.x=e.clientX;drag.y=e.clientY;
    if(!drag.moving&&Math.hypot(drag.x-drag.startX,drag.y-drag.startY)>3){
      drag.moving=true;liftSortItem(drag);
      document.body.classList.add(drag.kind?'card-dragging':'problem-dragging');scrollWhileSorting();
    }
  });
  document.addEventListener('pointerup',e=>{if(pointerSort?.pointer===e.pointerId){pointerSort.x=e.clientX;pointerSort.y=e.clientY;stopPointerSort(true);}});
  document.addEventListener('lostpointercapture',e=>{if(pointerSort?.pointer===e.pointerId)stopPointerSort(false);});
  document.addEventListener('keydown',e=>{if(pointerSort&&e.key==='Escape')stopPointerSort(false);});
  window.addEventListener('blur',()=>stopPointerSort(false));
  document.addEventListener('click',async e=>{
    if(e.target.closest?.('[data-drag-order],[data-drag-algorithm-problem]'))return;
    const t=e.target.closest('button,a,[data-open-contest],[data-open-algorithm]');if(!t)return;if(state.busy){e.preventDefault();return;}
    if(t.hasAttribute('data-settings-link')){
      let destination;
      try{destination=new URL(t.href,location.href);}catch(_){}
      if(destination&&destination.origin===location.origin&&destination.pathname===location.pathname&&parseSettingsHash(destination.hash)){
        e.preventDefault();const settings=parseSettingsHash(destination.hash);openSettings(settings.tab,{focus:settings.focus});
      }
    }
    else if(t.hasAttribute('data-problem-origin-unavailable')){e.preventDefault();toast('题目保存的链接不是可打开的网址。',true);}
    else if(t.hasAttribute('data-return-problem-list')){e.preventDefault();await returnFromProblemEditor();}
    else if(t.hasAttribute('data-nav')){e.preventDefault();await go(t.dataset.nav);}
    else if(t.hasAttribute('data-open-problem')){e.preventDefault();await go(`problem/${t.dataset.openProblem}`,{trigger:t});}
    else if(t.hasAttribute('data-select-code'))selectEditorCode();
    else if(t.hasAttribute('data-select-preview-code'))selectPreviewCode();
    else if(t.hasAttribute('data-copy-preview-code'))await copyPreviewCode();
    else if(t.hasAttribute('data-retry-sync'))await retryStateSync();
    else if(t.hasAttribute('data-retry-sidebar-art')){if(sidebarArtPreferenceError||!sidebarArtKnown)await loadSidebarArt();else{sidebarArtRequested='';renderSidebarArt();}}
    else if(t.hasAttribute('data-sidebar-art-step'))await stepSidebarArt(Number(t.dataset.sidebarArtStep));
    else if(t.hasAttribute('data-open-sidebar-art'))openImagePreview('art');
    else if(t.hasAttribute('data-open-avatar'))openImagePreview('avatar');
    else if(t.hasAttribute('data-image-preview-step'))stepImagePreview(Number(t.dataset.imagePreviewStep));
    else if(t.hasAttribute('data-open-contest')){e.preventDefault();await go(`contest/${t.dataset.openContest}`);}
    else if(t.hasAttribute('data-open-algorithm')){e.preventDefault();await go(`algorithm/${t.dataset.openAlgorithm}`);}
    else if(t.hasAttribute('data-open-snippet')){e.preventDefault();await go(`snippet/${t.dataset.openSnippet}`);}
    else if(t.hasAttribute('data-import-problems')){e.preventDefault();openProblemImport();}
    else if(t.hasAttribute('data-reverse-problems')){e.preventDefault();reverseAllProblemOrder();}
    else if(t.hasAttribute('data-new-problem')){e.preventDefault();const q=new URLSearchParams();if(t.dataset.newProblem)q.set('contest',t.dataset.newProblem);if(t.dataset.platform)q.set('platform',t.dataset.platform);if(t.dataset.newAlgorithm)q.set('algorithm',t.dataset.newAlgorithm);await go(`new-problem${q.size?'?'+q:''}`);}
    else if(t.hasAttribute('data-new-contest')){if(allowLeave())openContestForm('',t.dataset.newContest);}
    else if(t.hasAttribute('data-new-algorithm')){if(allowLeave())openAlgorithmForm();}
    else if(t.hasAttribute('data-new-snippet')){e.preventDefault();await go(`new-snippet?algorithm=${encodeURIComponent(t.dataset.newSnippet)}`);}
    else if(t.hasAttribute('data-copy-platform-site') && Object.hasOwn(platformSites,t.dataset.copyPlatformSite))await copyAddress(platformSites[t.dataset.copyPlatformSite],'官网');
    else if(t.hasAttribute('data-copy-problem-link')){e.preventDefault();await copyProblemLink(t.dataset.copyProblemLink);}
    else if(t.hasAttribute('data-edit-algorithm'))openAlgorithmForm(t.dataset.editAlgorithm);
    else if(t.hasAttribute('data-delete-algorithm'))deleteAlgorithm(t.dataset.deleteAlgorithm);
    else if(t.hasAttribute('data-edit-contest'))openContestForm(t.dataset.editContest);
    else if(t.hasAttribute('data-delete-contest'))deleteContest(t.dataset.deleteContest);
    else if(t.hasAttribute('data-add-algorithm-link'))addAlgorithmLinkRow();
    else if(t.hasAttribute('data-remove-algorithm-link'))t.closest('.link-row')?.remove();
    else if(t.hasAttribute('data-cph-case'))activateCphTest(Number(t.dataset.cphCase));
    else if(t.hasAttribute('data-add-cph-test'))addCphTest();
    else if(t.hasAttribute('data-remove-cph-test'))removeCphTest();
    else if(t.hasAttribute('data-save-cph-tests'))await saveCphTests();
    else if(t.hasAttribute('data-practice-problem'))await practiceProblem();
    else if(t.hasAttribute('data-run-cph-all'))await runCphTests(true);
    else if(t.hasAttribute('data-run-cph-current'))await runCphTests(false);
    else if(t.hasAttribute('data-stop-cph'))await stopCphTests();
    else if(t.hasAttribute('data-import-cph'))$('#cph-import-file')?.click();
    else if(t.hasAttribute('data-export-cph'))exportCphFile();
    else if(t.hasAttribute('data-reset-playground'))resetPlayground();
    else if(t.hasAttribute('data-copy-code'))await copyCode();
    else if(t.hasAttribute('data-delete-problem'))deleteProblem();
    else if(t.hasAttribute('data-delete-snippet'))deleteSnippet();
    else if(t.hasAttribute('data-unlink-contest'))unlinkContest();
    else if(t.hasAttribute('data-remove-algorithm-tag'))changeAlgorithmTag(t.dataset.removeAlgorithmTag,true);
    else if(t.hasAttribute('data-unlink-algorithm'))unlinkAlgorithm();
    else if(t.hasAttribute('data-open-compiler-settings'))await openSettings('compiler');
    else if(t.hasAttribute('data-open-profile-settings'))await openSettings('profile');
    else if(t.hasAttribute('data-close-modal')){if(settingsOpen)closeSettings();else closeModal();}
    else if(t.hasAttribute('data-retry'))await renderRoute(state.route);
  });
  document.addEventListener('click',async e=>{
    const row=e.target.closest?.('.problem-row-preview');
    if(!row||state.busy||modal.open)return;
    if(e.target.closest('button,a,.drag-handle'))return;
    const selection=window.getSelection();
    if(selection&&!selection.isCollapsed&&row.contains(selection.anchorNode))return;
    await openProblemPreview(row.dataset.problemPreview);
  });
  document.addEventListener('submit',e=>{if(e.target.id==='problem-form'||e.target.id==='snippet-form'||e.target.id==='playground-form')saveCurrentEditor(e);});
  document.addEventListener('input',e=>{
    if(e.target.closest('.field'))clearFieldError(e.target);
    if(e.target.id==='filter-query'){state.filter.q=e.target.value;updateTable();}
    else if(e.target.id==='contest-search')updateContests();
    else if(e.target.id==='algorithm-search')updateAlgorithms();
    else if(e.target.id==='cph-input'||e.target.id==='cph-expected-output'){commitCphFields();updateCphTestsState();updateSaveState();updateCphResultFreshness();}
    else if(e.target.id==='code-input'){highlightCode();updateCursor();updateCphResultFreshness();}
    else if(e.target.id==='editor-platform'){updateSaveState();}
    else if(e.target.id==='cph-time-limit'){state.cph.timeLimit=Math.max(50,Math.min(30000,Number(e.target.value)||3000));updateSaveState();}
    else if(e.target.closest('#problem-form'))updateSaveState();
    else if(e.target.closest('#snippet-form'))updateSaveState();
  });
  document.addEventListener('change',e=>{
    if(e.target.closest('.field'))clearFieldError(e.target);
    if(e.target.id==='code-lock-toggle'){changeEditorLock(e.target.checked);return;}
    if(e.target.id==='study-contest'){state.studyContest=e.target.value;updateStudyQueue();return;}
    if(e.target.id.startsWith('filter-')&&e.target.id!=='filter-query'){
      const key=e.target.id.replace('filter-','');state.filter[key]=e.target.value;
      updateTable();
    }else if(e.target.id==='contest-platform')updateContests();
    else if(e.target.id==='algorithm-category')updateAlgorithms();
    else if(e.target.id==='contest-form-platform'){e.target.value=canonicalPlatformValue(e.target.value);clearFieldError(e.target);}
    else if(e.target.id==='editor-contest'){refreshContestChoices();updateSaveState();}
    else if(e.target.name==='additional_contest'){const box=$('#contest-extra');box.querySelector('summary').textContent=`其他所属比赛（${box.querySelectorAll('input:checked').length}）`;updateSaveState();}
    else if(e.target.id==='editor-platform'){e.target.value=canonicalPlatformValue(e.target.value);updateSaveState();}
    else if(localStudy&&e.target.id==='editor-algorithm')changeAlgorithmTag(e.target.value);
    else if(e.target.id==='editor-language'){highlightCode();$('#code-file-type').textContent=`UTF-8 · ${extensions[e.target.value]||'.txt'}`;}
    else if(e.target.closest('#problem-form'))updateSaveState();
    else if(e.target.closest('#snippet-form'))updateSaveState();
  });
  document.addEventListener('keydown',e=>{
    if(modal.open&&imagePreview?.kind==='art'&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&['ArrowLeft','ArrowRight'].includes(e.key)){
      e.preventDefault();stepImagePreview(e.key==='ArrowLeft'?-1:1);return;
    }
    if(modal.open&&state.preview&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){
      e.preventDefault();selectPreviewCode();return;
    }
    const previewRow=e.target.closest?.('.problem-row-preview');
    if(previewRow&&e.target===previewRow&&(e.key==='Enter'||e.key===' ')){
      e.preventDefault();
      if(!state.busy&&!modal.open)openProblemPreview(previewRow.dataset.problemPreview);
      return;
    }
    const sortHandle=e.target.closest?.('[data-drag-algorithm-problem]');
    if(sortHandle&&e.altKey&&['ArrowUp','ArrowDown'].includes(e.key)&&!state.busy){
      e.preventDefault();
      const ids=algorithmProblemIds();
      const index=ids.indexOf(sortHandle.dataset.dragAlgorithmProblem);
      const target=index+(e.key==='ArrowUp'?-1:1);
      if(index<0||target<0||target>=ids.length)return;
      [ids[index],ids[target]]=[ids[target],ids[index]];
      const virtual=virtualTable(),route=state.route;
      saveAlgorithmProblemOrder(ids).then(()=>{
        if(virtual&&route===state.route)virtualTable()?.control(sortHandle.dataset.dragAlgorithmProblem,'.drag-handle')?.focus();
      });
      return;
    }
    if((e.key==='Enter'||e.key===' ')&&e.target.matches('.contest-card[data-open-contest],.algorithm-card[data-open-algorithm]')){e.preventDefault();if(!state.busy)go(e.target.hasAttribute('data-open-contest')?`contest/${e.target.dataset.openContest}`:`algorithm/${e.target.dataset.openAlgorithm}`);return;}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'&&state.editor){e.preventDefault();if(!modal.open)saveCurrentEditor();}else codeKeydown(e);
  });
  document.addEventListener('selectionchange',()=>{if(document.activeElement?.id==='code-input')scheduleSelectionUpdate();});
  document.addEventListener('keyup',e=>{if(e.target.id==='code-input'){updateCursor();scheduleSelectionUpdate();}});
  document.addEventListener('click',e=>{if(e.target.id==='code-input'){updateCursor();scheduleSelectionUpdate();}});
  document.addEventListener('scroll',e=>{if(e.target.id==='code-input')syncScroll();},true);
  window.addEventListener('beforeunload',e=>{if(state.busy||isDirty()){e.preventDefault();e.returnValue='';}});
  window.addEventListener('hashchange',async()=>{
    const settings=parseSettingsHash();
    if(settings){
      if(navigating)return;
      settingsBaseHash=history.state?.algoSettingsBaseHash||settingsBaseHash||'#home';
      settingsHistoryDepth=Number(history.state?.algoSettingsDepth)||0;
      settingsRoute=location.hash;
      if(settingsOpen){
        settingsFocus=settings.focus;
        if(settingsReady){
          const active=modal.querySelector('[data-settings-tab].active')?.dataset.settingsTab;
          if(active!==settings.tab)showSettingsTab(settings.tab);
          else if(settings.focus)focusSettingsAnchor(settings.focus);
        }
      }else await openSettings(settings.tab,{focus:settings.focus,syncURL:false,initial:true});
      return;
    }
    if(navigating)return;
    const route=location.hash.slice(1)||'home';
    if(settingsOpen){
      const returningToBase=route===state.route||location.hash===(settingsBaseHash||'#home');
      if(state.busy||(!returningToBase&&!allowLeave())){
        history.replaceState(history.state,'',location.pathname+location.search+(settingsRoute||settingsURL('profile')));
        return;
      }
      settingsOpen=false;settingsReady=false;settingsOpenGeneration++;settingsRoute='';settingsFocus='';closeModal();
    }
    if(route===state.route)return;
    const accepted=approvedProblemReturn;approvedProblemReturn=false;
    if(state.busy||(!accepted&&!allowLeave())){navigating=true;location.hash=state.route;setTimeout(()=>{navigating=false;},0);return;}
    const editor=state.editor,context=editor?.returnContext;
    const returning=!!context&&route===context.route&&isProblemRoute(state.route);
    state.editor=null;state.route=route;
    await renderRoute(route);
    if(returning)await restoreProblemReturnContext(context,editor);
  });
  modal.addEventListener('cancel',e=>{e.preventDefault();if(settingsOpen)closeSettings();else if(imagePreview||modal.querySelector('[data-problem-preview-dialog]'))closeModal();});
  renderSidebarArt();loadSidebarArt();
  const initialSettings=parseSettingsHash();
  if(initialSettings&&!history.state?.algoSettingsEntry){
    const initialHash=location.hash,baseHash='#home';
    history.replaceState(history.state,'',location.pathname+location.search+baseHash);
    history.pushState({...history.state,algoSettingsEntry:true,algoSettingsBaseHash:baseHash,algoSettingsDepth:1},'',initialHash);
  }
  state.route=initialSettings?'home':(location.hash.slice(1)||'home');
  renderRoute(state.route);
  if(initialSettings)openSettings(initialSettings.tab,{focus:initialSettings.focus,syncURL:false,initial:true});
})();
