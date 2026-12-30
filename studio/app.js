/* Parlā Studio — client portal app.
   Runs in preview mode (sample data, role switch) until config.js points at a Supabase project. */
(function(){
"use strict";
const cfg=window.STUDIO_CONFIG||{};
const LIVE=!!(cfg.SUPABASE_URL&&cfg.SUPABASE_ANON_KEY&&window.supabase);
const DESIGNER_NAME=cfg.DESIGNER_NAME||"Corina";

/* ---------- helpers ---------- */
const $=(s,r)=>(r||document).querySelector(s);
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uid=()=>"x"+Math.random().toString(36).slice(2,10)+Date.now().toString(36);
const mapMeeting=mt=>({id:mt.id,when:mt.when,where:mt.where||"",notes:mt.notes||"",change_request:mt.change_request,status:mt.status||"confirmed",proposed_by:mt.proposed_by,thread:mt.thread||[],options:mt.options||[]});
const linkify=t=>esc(t).replace(/(https?:\/\/[^\s<]+)/g,u=>`<a class="link" href="${u}" target="_blank" rel="noopener">${u.replace(/^https?:\/\//,"").replace(/\/$/,"")}</a>`);
const DF=new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric"});
const DFY=new Intl.DateTimeFormat("en-US",{month:"long",day:"numeric",year:"numeric"});
const DFW=new Intl.DateTimeFormat("en-US",{weekday:"long",month:"long",day:"numeric"});
const TF=new Intl.DateTimeFormat("en-US",{hour:"numeric",minute:"2-digit"});
const fmtDate=iso=>iso?DF.format(new Date(iso)):"";
const fmtLong=iso=>iso?DFY.format(new Date(iso)):"";
const fmtWeek=iso=>iso?DFW.format(new Date(iso)):"";
const fmtTime=iso=>iso?TF.format(new Date(iso)):"";
const fmtStamp=iso=>iso?`${fmtDate(iso)} · ${fmtTime(iso)}`:"";
const money=n=>n==null?"":"$"+Number(n).toLocaleString("en-US",{minimumFractionDigits:n%1?2:0,maximumFractionDigits:2});
const toLocalInput=iso=>{if(!iso)return"";const d=new Date(iso);const p=n=>String(n).padStart(2,"0");return`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;};
const toDateInput=iso=>iso?toLocalInput(iso).slice(0,10):"";
let toastT;function toast(msg){const t=$("#toast");t.textContent=msg;t.classList.add("show");clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove("show"),2200);}
const readFile=f=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(f);});

/* Automatic room sorting for conversation notes. A note is filed under the room whose
   words it uses most; ties or no match leave it Unsorted for a person to place. */
const ROOM_WORDS={
  "Entry & outdoor":["entry","entrance","front door","back door","mudroom","shoes","coats","outdoor","outside","garden","firepit","fire pit","patio","deck","yard","surf","board","bike","wetsuit","outdoor shower","landing","porch","gate","fence","planter"],
  "Kitchen":["kitchen","island","counter","countertop","range","stove","oven","fridge","sink","pantry","cabinet","backsplash","dishwasher","table","dining","breakfast","toaster","kettle","cooking","cook"],
  "Living":["living","couch","sofa","fireplace","tv","television","game night","lounge","rug","coffee table","bookshelf","shelves"],
  "Bedrooms":["bedroom","bed","closet","wardrobe","sleep","nightstand","curtain","blackout","dresser","zoe","nursery","kids room"],
  "Bathrooms":["bathroom","bath","shower","toilet","vanity","tile","bidet","mirror","towel","tub","sink"],
  "Loft & office":["loft","office","desk","attic","upstairs","work from home","wfh","study","monitor","projector screen"],
  "Hosting":["host","hosting","guests","guest","party","dinner party","stay over","overnight","entertain","dishware","plates","glasses"]
};
function autoRoom(text,rooms){
  const t=" "+String(text||"").toLowerCase().replace(/[^a-z0-9' ]+/g," ")+" ";
  let best=null,bestN=0,tie=false;
  for(const room of rooms){
    const words=ROOM_WORDS[room]||[room.toLowerCase()];
    let n=0;for(const w of words){const re=new RegExp("(^|\\W)"+w.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"(s|es)?(\\W|$)","g");n+=(t.match(re)||[]).length;}
    if(n>bestN){best=room;bestN=n;tie=false;}else if(n===bestN&&n>0)tie=true;
  }
  return bestN>0&&!tie?best:"";
}

/* Draft a directive from a conversation: a few short statements, second person, from the message and its replies. */
function secondPerson(t){
  const map=[[/\bwe'd\b/gi,"you'd"],[/\bwe're\b/gi,"you're"],[/\bwe've\b/gi,"you've"],[/\bwe\b/gi,"you"],[/\bour\b/gi,"your"],[/\bours\b/gi,"yours"],[/\bus\b/gi,"you"],[/\bI'd\b/g,"you'd"],[/\bI'm\b/g,"you're"],[/\bIm\b/g,"you're"],[/\bI've\b/g,"you've"],[/\bI\b/g,"you"],[/\bmy\b/gi,"your"],[/\bmine\b/gi,"yours"],[/\bme\b/gi,"you"]];
  for(const [re,to] of map)t=t.replace(re,(m,_g,off)=>off===0?to[0].toUpperCase()+to.slice(1):to);
  return t.replace(/\byou (am|are)\b/g,"you are").replace(/\byou was\b/g,"you were");
}
const DIR_WORDS=/\b(want|wants|need|needs|prefer|keep|move|remove|add|put|place|use|store|storage|open|close|wall|window|door|light|lighting|shelf|shelves|unit|desk|table|bed|sofa|couch|kitchen|bath|closet|office|studio|loft|room|space|corner|north|south|east|west|white|wood|warm|dark|soft|quiet|big|bigger|small|smaller|more|less|without|instead|rather|so that|because|important|love|hate|like|dislike|should|must|always|never|idea|thinking|plan)\b/i;
function suggestDirective(n){
  const did=(project&&project.designer||{}).id;
  const texts=[{t:n.body||"",d:n.author_id===did}].concat((n.replies||[]).map(r=>({t:r.body||"",d:r.author_id===did})));
  const all=[];
  texts.forEach(({t,d:byDesigner},ti)=>{
    const clean=String(t).replace(/https?:\/\/\S+/g,"").replace(/\s+/g," ").trim();
    (clean.match(/[^.!?\n]+[.!?]?/g)||[]).forEach((x,i)=>{
      x=x.trim();if(!x)return;
      const words=x.split(/\s+/).length;
      let score=0;
      if(/\?$/.test(x))score-=5;
      if(/^(hi|hey|hello|thanks|thank you|ok|okay|yes|no|sure|great|sounds good)\b/i.test(x))score-=5;
      if(words<4)score-=3;
      if(words>=6&&words<=24)score+=2;
      if(words>34)score-=2;
      score+=Math.min(3,(x.match(new RegExp(DIR_WORDS.source,"gi"))||[]).length);
      if(ti===0&&i===0)score+=1;
      all.push({x,score,order:all.length,byDesigner,greeting:/^(hi|hey|hello|thanks|thank you)\b/i.test(x)});
    });
  });
  let keep=all.filter(a=>a.score>0).sort((a,b)=>b.score-a.score).slice(0,3).sort((a,b)=>a.order-b.order);
  if(!keep.length)keep=all.filter(a=>!a.greeting).sort((a,b)=>b.score-a.score).slice(0,1);
  if(!keep.length)keep=all.slice(0,1);
  const out=keep.map(({x,byDesigner})=>{
    let t=x.replace(/\?$/,".").replace(/^(can|could|would|will|should|do you think) (we|you|i) /i,"").replace(/^(can|could|should|will) (the|a|an) /i,"$2 ");
    if(t.length>160){const cut=t.slice(0,160);const at=Math.max(cut.lastIndexOf(", "),cut.lastIndexOf(" and "),cut.lastIndexOf(" so "));t=(at>60?cut.slice(0,at):cut).trim();}
    t=t.replace(/^(so|also|and|but|ok|okay|well|yes|sure)[,\s]+/i,"");
    t=byDesigner?t.replace(/^(I would|I'd|I'll|I think|I'd suggest|I suggest|I would suggest|let's|we'll|we could|we can)\s+/i,""):secondPerson(t);
    t=t.charAt(0).toUpperCase()+t.slice(1);
    if(!/[.!]$/.test(t))t+=".";
    return t;
  });
  return out.join(" ");
}
const STATUS={noted:"Noted",directive:"Added as a directive",integrated:"Integrated"};
const noteStatus=n=>n.status||(n.integrated_at?"integrated":"");
/* ---------- state ---------- */
let store=null, me=null, project=null, route="home", notifs=[];
let ui={qSel:{},qAsk:false,qDraft:{},qOpen:{},qNew:{},qBack:null,voiceFile:false,room:"all",sort:"recent",open:{},review:false,payOpen:null,projEdit:false,toDir:{},commentOpen:{},reqOpen:false,roomEdit:null,roomAdd:false,editing:{},composeImgs:[],replyOpen:{},stageEdit:null,meetingEdit:false,askOpen:false,jumpNote:null,meetHist:false,meetReply:false,noteRoom:"",noteEdit:null,notesMeeting:null,notesDrafts:null,notesDrafting:false,focusNote:false,newSession:false,notesTab:"meetings",notesSort:"date",snCat:"",snSort:"date",snEdit:null,snNewFor:null,snExtra:[],snManage:false,sessionEdit:false,sessionDel:false};
const isDesigner=()=>me&&me.role==="designer";
const member=id=>(project.members||[]).find(m=>m.id===id)||{name:"—"};
const nameOf=id=>member(id).name;

/* ---------- Preview store (sample data in this browser only) ---------- */
class MockStore{
  constructor(){this.key="parla-studio-preview-v7-"+(cfg.PREVIEW_AS||"any");}
  load(){
    let saved=null;try{saved=JSON.parse(localStorage.getItem(this.key)||"null");}catch(e){}
    this.all=saved&&saved.all?saved.all:JSON.parse(JSON.stringify(window.SAMPLE_PROJECTS||[window.SAMPLE_PROJECT]));
    this.studio=saved&&saved.studio?saved.studio:JSON.parse(JSON.stringify(window.SAMPLE_STUDIO_NOTES||[]));
    this.project=this.all.find(p=>p.id===(saved&&saved.pid))||this.all[0];
    this.meId=cfg.PREVIEW_AS||(saved&&saved.meId)||"u-cori";
  }
  persist(){try{localStorage.setItem(this.key,JSON.stringify({all:this.all,studio:this.studio,pid:this.project.id,meId:this.meId}));}catch(e){}}
  async init(){this.load();const mine=this.all.filter(p=>p.members.some(m=>m.id===this.meId));if(!mine.includes(this.project))this.project=mine[0];return{me:this.project.members.find(m=>m.id===this.meId),project:this.project};}
  async loadProject(id){this.project=this.all.find(p=>p.id===id)||this.project;this.persist();return this.project;}
  async listProjects(){const did=this.meId;return this.all.filter(p=>p.members.some(m=>m.id===did)).map(p=>{const dz=(p.designer||{}).id;const cs=p.stages.find(s=>s.status==="current");return{id:p.id,name:p.name,clients:p.members.filter(m=>m.role==="client").map(m=>m.name).join(" & "),unread:p.notes.filter(n=>!n.read_at&&n.author_id!==dz).length,changed:p.intake.flatMap(x=>x.questions).filter(q=>q.updated_by&&q.updated_by!==dz&&!q.seen_by_designer).length,stage:cs?cs.title:"",stage_due:cs?cs.due:null,meeting:p.meeting?p.meeting.when:null,meeting_request:!!(p.meeting&&p.meeting.change_request),payment_requested:p.stages.filter(x=>x.payment.status==="requested").length,last_activity:[...p.notes.map(n=>n.created_at),...p.notes.flatMap(n=>n.replies.map(r=>r.created_at))].sort().pop()||null};});}
  switchUser(id){this.meId=id;this.persist();return this.project.members.find(m=>m.id===id);}
  reset(){try{localStorage.removeItem(this.key);}catch(e){}this.load();return{me:this.project.members.find(m=>m.id===this.meId),project:this.project};}
  async createProject(name,clients){const p=JSON.parse(JSON.stringify(window.SAMPLE_PROJECT));p.id=uid();p.name=name;p.members=[p.designer,...clients.map(c=>({id:uid(),name:c.name||c.email.split("@")[0],email:c.email,role:"client"}))];p.notes=[];p.notifs=[];p.meeting=null;p.documents=[];p.architect_images=[];p.pinterest_url="";p.pinterest_note="";p.intake.forEach(s=>{s.title=s.room||s.title;s.questions=[];});p.stages.forEach((s,i)=>{s.status=i===0?"current":"upcoming";s.due=null;s.payment={status:s.fee?"upcoming":"free",amount:s.fee||0,date:null};});this.all.push(p);this.project=p;this.persist();return p.id;}
  async signIn(){return{ok:true};}
  async signInEmail(){return{ok:true};}
  async checkPin(){return true;}
  async tellClients(qid){const q=this.project.intake.flatMap(s=>s.questions).find(x=>x.id===qid);this.project.notifs=this.project.notifs||[];this.project.members.filter(m=>m.role==="client").forEach(m=>this.project.notifs.push({id:uid(),to:m.id,subject:"New directive · "+this.project.name,body:q?q.directive:"",link:"#directives",created_at:new Date().toISOString(),seen_at:null}));this.persist();}
  async ensureCred(){}
  async signOut(){}
  async setMyName(n){this.all.forEach(p=>{const m=p.members.find(x=>x.id===this.meId);if(m)m.name=n;});this.persist();}
  async setMyEmail(em){this.all.forEach(p=>{const m=p.members.find(x=>x.id===this.meId);if(m)m.email=em;});this.persist();return{ok:true};}
  async loadNotifs(){return (this.project.notifs||[]).filter(n=>n.to===this.meId);}
  async markNotifSeen(id){const n=(this.project.notifs||[]).find(x=>x.id===id);if(n)n.seen_at=new Date().toISOString();this.persist();}
  async markNotifsSeenByLink(link){(this.project.notifs||[]).forEach(n=>{if(n.to===this.meId&&!n.seen_at&&n.link===link)n.seen_at=new Date().toISOString();});this.persist();}
  async markAllNotifsSeen(){(this.project.notifs||[]).forEach(n=>{if(n.to===this.meId&&!n.seen_at)n.seen_at=new Date().toISOString();});this.persist();}
  async uploadImage(file){return readFile(file);}
  async saveAnswer(qid,text){for(const s of this.project.intake)for(const q of s.questions)if(q.id===qid){q.a=text;q.updated_at=new Date().toISOString();q.updated_by=me.id;q.seen_by_designer=me.role==="designer";}this.persist();}
  async markAnswerSeen(qid){for(const s of this.project.intake)for(const q of s.questions)if(q.id===qid)q.seen_by_designer=true;this.persist();}
  async addDirective(sid,text,extra){const s=this.project.intake.find(x=>x.id===sid);const q={id:uid(),q:"",a:"",directive:text,directive_reviewed:true,images:(extra&&extra.images)||[],source_note_id:(extra&&extra.source_note_id)||null,source_meeting_id:(extra&&extra.source_meeting_id)||null,source_session_id:(extra&&extra.source_session_id)||null,updated_at:new Date().toISOString(),updated_by:me.id,added_by:me.id,seen_by_designer:me.role==="designer"};s.questions.push(q);this.persist();return q;}
  async addQuestion(sid,text){const s=this.project.intake.find(x=>x.id===sid);const q={id:uid(),q:text,a:"",directive:"",directive_reviewed:false,updated_at:null,updated_by:null,seen_by_designer:true};s.questions.push(q);this.persist();return q;}
  async deleteDirective(qid){for(const s of this.project.intake)s.questions=s.questions.filter(q=>q.id!==qid);this.persist();}
  async addComment(qid,body){const c={id:uid(),author_id:me.id,body,created_at:new Date().toISOString()};for(const s of this.project.intake)for(const q of s.questions)if(q.id===qid){q.comments=q.comments||[];q.comments.push(c);if(me.role!=="designer"){q.seen_by_designer=false;q.updated_by=me.id;q.updated_at=c.created_at;}}this.persist();return c;}
  async saveDirective(qid,patch){for(const s of this.project.intake)for(const q of s.questions)if(q.id===qid)Object.assign(q,patch);this.persist();}
  async addDocument(doc){this.project.documents.push({id:uid(),added_by:me.id,...doc});this.persist();}
  async removeDocument(id){this.project.documents=this.project.documents.filter(x=>x.id!==id);this.persist();}
  async addNote(n){const note={id:uid(),author_id:me.id,room:n.room||"",body:n.body,images:n.images||[],created_at:new Date().toISOString(),edited_at:null,read_at:me.role==="designer"?new Date().toISOString():null,integrated_at:null,replies:[]};this.project.notes.unshift(note);this.persist();return note;}
  async editNote(id,body){const n=this.project.notes.find(x=>x.id===id);if(n){n.body=body;n.edited_at=new Date().toISOString();if(me.role!=="designer")n.read_at=null;}this.persist();}
  async setNoteRoom(id,room){const n=this.project.notes.find(x=>x.id===id);if(n)n.room=room;this.persist();}
  async markRead(id,on){const n=this.project.notes.find(x=>x.id===id);if(n)n.read_at=on?new Date().toISOString():null;this.persist();}
  async markIntegrated(id,on){const n=this.project.notes.find(x=>x.id===id);if(n)n.integrated_at=on?new Date().toISOString():null;this.persist();}
  async summarize(id){await new Promise(r=>setTimeout(r,600));const n=this.project.notes.find(x=>x.id===id);return suggestDirective(n);}
  async setStatus(id,st){const n=this.project.notes.find(x=>x.id===id);if(n){n.status=st;n.status_at=st?new Date().toISOString():null;n.integrated_at=st==="integrated"?n.status_at:null;if(st&&!n.read_at)n.read_at=n.status_at;}this.persist();}
  async addReply(noteId,body){const n=this.project.notes.find(x=>x.id===noteId);const r={id:uid(),author_id:me.id,body,created_at:new Date().toISOString()};n.replies.push(r);this.persist();return r;}
  async saveStage(st){const i=this.project.stages.findIndex(x=>x.id===st.id);if(i<0){st.id=uid();this.project.stages.push(st);}else this.project.stages[i]=st;this.project.stages.sort((a,b)=>a.order-b.order);this.persist();}
  async deleteStage(id){this.project.stages=this.project.stages.filter(x=>x.id!==id);this.persist();}
  async saveMeeting(m){if(!m.id)m.id=uid();const p=this.project;p.meetings=p.meetings||[];const i=p.meetings.findIndex(x=>x.id===m.id);if(i>=0)p.meetings[i]=m;else p.meetings.unshift(m);p.meetings.sort((a,b)=>new Date(b.when)-new Date(a.when));p.meeting=p.meetings[0];this.persist();}
  async addMeetingNote(n){const p=this.project;p.meetingNotes=p.meetingNotes||[];const row={id:uid(),created_at:new Date().toISOString(),author_id:me.id,directive_id:null,skipped:false,...n};p.meetingNotes.push(row);this.persist();return row;}
  async updateMeetingNote(id,patch){const n=(this.project.meetingNotes||[]).find(x=>x.id===id);if(n)Object.assign(n,patch);this.persist();}
  async deleteMeetingNote(id){this.project.meetingNotes=(this.project.meetingNotes||[]).filter(x=>x.id!==id);this.persist();}
  async draftFromNotes(ids){await new Promise(r=>setTimeout(r,500));return draftsFallback(ids);}
  async listStudioNotes(){return this.studio;}
  async addSource(x){const row={id:uid(),created_at:new Date().toISOString(),...x};this.studio.unshift(row);this.persist();return row;}
  async updateSource(id,patch){const x=this.studio.find(r=>r.id===id);if(x)Object.assign(x,patch);this.persist();}
  async deleteSource(id){const i=this.studio.findIndex(r=>r.id===id);if(i>=0)this.studio.splice(i,1);this.persist();}
  async loadQuestions(){return this.project.questions||[];}
  async sendQuestions(ids){const p=this.project;p.questions=p.questions||[];let n=0;const at=new Date().toISOString();for(const id of ids){const m=(p.meetingNotes||[]).find(x=>x.id===id);if(!m||!m.question||p.questions.some(q=>q.note_id===id))continue;p.questions.push({id:uid(),note_id:id,room:m.room||"",question:m.question,created_at:at,sent_by:me.id,replies:[]});n++;}if(n){p.notifs=p.notifs||[];p.members.filter(m=>m.role==="client").forEach(m=>p.notifs.unshift({id:uid(),to:m.id,subject:`${me.name} has ${n===1?"a question":n+" questions"} for you · ${p.name}`,body:"Type your answer or record a voice memo, whichever is easier.",link:"#conversation",created_at:new Date().toISOString(),seen_at:null}));}this.persist();return n;}
  async takeBackQuestion(id){this.project.questions=(this.project.questions||[]).filter(q=>q.id!==id);this.persist();}
  async addQuestionReply(qid,x){const p=this.project,q=p.questions.find(y=>y.id===qid);const row={id:uid(),author_id:me.id,body:x.body||"",audio_path:x.blob?"preview":null,audio_url:x.blob?await readFile(x.blob):null,audio_seconds:x.secs||null,created_at:new Date().toISOString(),seen_at:null};q.replies.push(row);p.notifs=p.notifs||[];const mine=me.role==="designer";p.members.filter(m=>mine?m.role==="client":m.role==="designer").forEach(m=>p.notifs.unshift({id:uid(),to:m.id,subject:`${me.name} ${mine?"replied about your answers":"answered your questions"} · ${p.name}`,body:`${q.question}\n— ${x.blob?"Voice memo":x.body}`,link:"#conversation",created_at:row.created_at,seen_at:null}));this.persist();return row;}
  async markQuestionRepliesSeen(){for(const q of this.project.questions||[])for(const x of q.replies)if(x.author_id!==me.id&&!x.seen_at)x.seen_at=new Date().toISOString();this.persist();}
  async addSession(x){const p=this.project;p.noteSessions=p.noteSessions||[];const row={id:uid(),created_at:new Date().toISOString(),...x};p.noteSessions.push(row);this.persist();return row;}
  async updateSession(id,patch){const x=(this.project.noteSessions||[]).find(r=>r.id===id);if(x)Object.assign(x,patch);this.persist();}
  async deleteSession(id){const p=this.project;p.noteSessions=(p.noteSessions||[]).filter(r=>r.id!==id);p.meetingNotes=(p.meetingNotes||[]).filter(n=>n.session_id!==id);this.persist();}
  async addImage(img){this.project.architect_images.push({id:uid(),...img});this.persist();}
  async removeImage(id){this.project.architect_images=this.project.architect_images.filter(x=>x.id!==id);this.persist();}
  async savePinterest(url,note){this.project.pinterest_url=url;this.project.pinterest_note=note;this.persist();}
  async setRooms(rooms){const p=this.project;const removed=p.rooms.filter(r=>!rooms.includes(r));for(const r of removed){const sec=p.intake.find(x=>x.room===r);if(sec&&sec.questions.length)throw new Error(`"${r}" still has directives; move or delete them first`);}p.intake=p.intake.filter(x=>!removed.includes(x.room));for(const r of rooms)if(!p.intake.some(x=>x.room===r))p.intake.push({id:uid(),title:r,room:r,questions:[]});p.intake.sort((a,b)=>rooms.indexOf(a.room)-rooms.indexOf(b.room));p.rooms=rooms;this.persist();}
  async renameRoom(old,nw){const p=this.project;p.rooms=p.rooms.map(r=>r===old?nw:r);p.intake.forEach(s=>{if(s.room===old){s.room=nw;s.title=nw;}});p.notes.forEach(n=>{if(n.room===old)n.room=nw;});(p.meetingNotes||[]).forEach(n=>{if(n.room===old)n.room=nw;});this.persist();}
  async setEmailAlerts(on){this.project.members.forEach(m=>{if(m.id===this.meId)m.email_alerts=on;});this.persist();}
  async updateProject(name,clients){const p=this.project;p.name=name;const keep=p.members.filter(m=>m.role!=="client");p.members=[...keep,...clients.map(c=>{const ex=p.members.find(m=>(m.email||"").toLowerCase()===c.email);return ex?{...ex,name:c.name||ex.name}:{id:uid(),name:c.name||c.email.split("@")[0],email:c.email,role:"client"};})];this.persist();}
}

/* ---------- Supabase store ---------- */
class SupabaseStore{
  constructor(){this.sb=window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY);}
  async init(){
    const {data:{session}}=await this.sb.auth.getSession();
    if(!session)return null;
    const u=session.user;
    await this.sb.rpc("join_invited_projects");
    const {data:prof}=await this.sb.from("profiles").select("*").eq("id",u.id).maybeSingle();
    if(!prof){await this.sb.from("profiles").upsert({id:u.id,email:u.email,name:(u.email||"").split("@")[0]});}
    const designerEmails=[].concat(cfg.DESIGNER_EMAILS||[],cfg.DESIGNER_EMAIL||[]).map(e=>String(e).toLowerCase());
    const designer=designerEmails.includes((u.email||"").toLowerCase());
    const prefix=(u.email||"").split("@")[0];
    let nm=prof&&prof.name||"";
    if(designer&&(!nm||nm.toLowerCase()===prefix.toLowerCase())){nm=DESIGNER_NAME;await this.sb.from("profiles").update({name:nm}).eq("id",u.id);}
    me={id:u.id,email:u.email,name:nm||prefix,role:designer?"designer":"client",email_alerts:!!(prof&&prof.email_alerts)};
    const {data:mems}=await this.sb.from("project_members").select("project_id, projects(id,name)").eq("user_id",u.id);
    this.projects=(mems||[]).map(m=>m.projects).filter(Boolean);
    let pid=null;try{pid=localStorage.getItem("parla-studio-project");}catch(e){}
    const chosen=this.projects.find(p=>p.id===pid)||this.projects[0];
    if(!chosen)return{me,project:null};
    return{me,project:await this.loadProject(chosen.id)};
  }
  async listProjects(){const {data}=await this.sb.rpc("project_summaries");this.projects=(data||[]).map(p=>({id:p.id,name:p.name}));return data||[];}
  async loadProject(id){
    const sb=this.sb;
    const [{data:p},{data:mems},{data:secs},{data:qs},{data:notes},{data:reps},{data:stages},{data:meet},{data:imgs}]=await Promise.all([
      sb.from("projects").select("*").eq("id",id).single(),
      sb.from("project_members").select("user_id, role, profiles(id,name,email,email_alerts)").eq("project_id",id),
      sb.from("intake_sections").select("*").eq("project_id",id).order("position"),
      sb.from("intake_questions").select("*").eq("project_id",id).order("position"),
      sb.from("notes").select("*").eq("project_id",id).order("created_at",{ascending:false}),
      sb.from("note_replies").select("*").eq("project_id",id).order("created_at"),
      sb.from("stages").select("*").eq("project_id",id).order("position"),
      sb.from("meetings").select("*").eq("project_id",id).order("when",{ascending:false}),
      sb.from("architect_images").select("*").eq("project_id",id).order("position")
    ]);
    const {data:docs}=await sb.from("documents").select("*").eq("project_id",id).order("position");
    const {data:invs}=await sb.from("project_invites").select("email,name").eq("project_id",id);
    const {data:cmts}=await sb.from("directive_comments").select("*").eq("project_id",id).order("created_at");
    const {data:mnotes}=await sb.from("meeting_notes").select("*").eq("project_id",id).order("created_at");
    const {data:nsess}=await sb.from("note_sessions").select("*").eq("project_id",id).order("at",{ascending:false});
    const {data:srcs}=await sb.from("designer_notes").select("*").or(`project_id.is.null,project_id.eq.${id}`).order("created_at",{ascending:false});
    const questions=await this.loadQuestions(id);
    const meets=(meet||[]).map(mapMeeting);
    try{localStorage.setItem("parla-studio-project",id);}catch(e){}
    const members=(mems||[]).map(m=>({id:m.user_id,role:m.role,name:m.profiles?m.profiles.name:"—",email:m.profiles?m.profiles.email:"",email_alerts:!!(m.profiles&&m.profiles.email_alerts)}));
    this.pid=id;
    return{
      id:p.id,name:p.name,designer:members.find(m=>m.role==="designer"),members,invites:invs||[],
      rooms:p.rooms||[],pin:p.pin||"",pinterest_url:p.pinterest_url||"",pinterest_note:p.pinterest_note||"",
      architect_images:imgs||[],documents:docs||[],
      intake:(secs||[]).map(s=>({id:s.id,title:s.title,room:s.room||"",questions:(qs||[]).filter(q=>q.section_id===s.id).map(q=>({id:q.id,q:q.question||"",a:q.answer||"",directive:q.directive||"",directive_reviewed:!!q.directive_reviewed,images:q.images||[],source_note_id:q.source_note_id,source_meeting_id:q.source_meeting_id,source_session_id:q.source_session_id,comments:(cmts||[]).filter(c=>c.question_id===q.id),updated_at:q.updated_at,updated_by:q.updated_by,added_by:q.added_by,seen_by_designer:q.seen_by_designer}))})),
      notes:(notes||[]).map(n=>({...n,images:n.images||[],replies:(reps||[]).filter(r=>r.note_id===n.id)})),
      process:p.process||[],
      stages:(stages||[]).map(s=>({id:s.id,order:s.position,title:s.title,focus:s.focus||"",desc:s.description||"",deliverable:s.deliverable||"",due:s.due,status:s.status,standard:s.standard,fee:s.fee,hourly:s.hourly,payment:{status:s.payment_status||"upcoming",amount:s.payment_amount,date:s.payment_date}})),
      meetings:meets,meeting:meets[0]||null,meetingNotes:mnotes||[],noteSessions:nsess||[],questions
    };
  }
  async setMyName(n){await this.sb.from("profiles").update({name:n}).eq("id",me.id);}
  async setMyEmail(em){const {error}=await this.sb.auth.updateUser({email:em},{emailRedirectTo:location.origin+location.pathname});if(error)return{ok:false,error:error.message};return{ok:true};}
  async loadNotifs(){const {data}=await this.sb.from("notifications").select("id,subject,body,link,created_at,seen_at").eq("to_user",me.id).order("created_at",{ascending:false}).limit(30);return data||[];}
  async markNotifSeen(id){await this.sb.from("notifications").update({seen_at:new Date().toISOString()}).eq("id",id);}
  async markNotifsSeenByLink(link){await this.sb.from("notifications").update({seen_at:new Date().toISOString()}).eq("to_user",me.id).eq("link",link).is("seen_at",null);}
  async markAllNotifsSeen(){await this.sb.from("notifications").update({seen_at:new Date().toISOString()}).eq("to_user",me.id).is("seen_at",null);}
  // Email-only sign-in: the account credential is derived from the address, so nothing to remember.
  async cred(email){const buf=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("parla-studio:"+email.toLowerCase()));return "s"+Array.from(new Uint8Array(buf)).map(b=>b.toString(16).padStart(2,"0")).join("").slice(0,40);}
  async signInEmail(email){
    const password=await this.cred(email);
    let {error}=await this.sb.auth.signInWithPassword({email,password});
    if(!error)return{ok:true};
    const {data:pid}=await this.sb.rpc("email_ok",{p_email:email});
    if(!pid)return{ok:false,error:"No project for that email yet. Check the address with "+DESIGNER_NAME+"."};
    const r=await this.sb.auth.signUp({email,password});
    if(r.error)return{ok:false,error:r.error.message};
    if(!r.data.session)return{ok:false,error:"Check your email to confirm, then sign in again."};
    return{ok:true};
  }
  async tellClients(qid){await this.sb.rpc("notify_directive",{p_question:qid});}
  async checkPin(pin){const {data}=await this.sb.rpc("designer_pin_ok",{p_pin:pin});return !!data;}
  // One-time: an account that signed in by link (before email-only) gets its derived credential set.
  async ensureCred(){try{if(localStorage.getItem("parla-studio-cred")==="1")return;const password=await this.cred(me.email);const {error}=await this.sb.auth.updateUser({password});if(!error)localStorage.setItem("parla-studio-cred","1");}catch(e){}}
  async signIn(email){const {error}=await this.sb.auth.signInWithOtp({email,options:{emailRedirectTo:location.origin+location.pathname}});return{ok:!error,error:error&&error.message};}
  async signOut(){await this.sb.auth.signOut();}
  async uploadImage(file){
    const path=`${this.pid}/${Date.now()}-${file.name.replace(/[^\w.\-]+/g,"_")}`;
    const {error}=await this.sb.storage.from("studio").upload(path,file,{upsert:false});
    if(error)throw error;
    return this.sb.storage.from("studio").getPublicUrl(path).data.publicUrl;
  }
  async saveAnswer(qid,text){await this.sb.from("intake_questions").update({answer:text,updated_at:new Date().toISOString(),updated_by:me.id,seen_by_designer:me.role==="designer"}).eq("id",qid);}
  async markAnswerSeen(qid){await this.sb.from("intake_questions").update({seen_by_designer:true}).eq("id",qid);}
  async addDirective(sid,text,extra){const {data,error}=await this.sb.from("intake_questions").insert({project_id:this.pid,section_id:sid,position:Date.now(),question:"",answer:"",directive:text,directive_reviewed:true,images:(extra&&extra.images)||[],source_note_id:(extra&&extra.source_note_id)||null,source_meeting_id:(extra&&extra.source_meeting_id)||null,source_session_id:(extra&&extra.source_session_id)||null,updated_at:new Date().toISOString(),updated_by:me.id,added_by:me.id,seen_by_designer:me.role==="designer"}).select().single();if(error)throw error;return{id:data.id,q:"",a:"",directive:data.directive,directive_reviewed:true,images:data.images||[],source_note_id:data.source_note_id,source_meeting_id:data.source_meeting_id,source_session_id:data.source_session_id,comments:[],updated_at:data.updated_at,updated_by:data.updated_by,added_by:data.added_by,seen_by_designer:data.seen_by_designer};}
  async addQuestion(sid,text){const {data,error}=await this.sb.from("intake_questions").insert({project_id:this.pid,section_id:sid,position:Date.now(),question:text}).select().single();if(error)throw error;return{id:data.id,q:text,a:"",directive:"",directive_reviewed:false,updated_at:null,updated_by:null,seen_by_designer:true};}
  async deleteDirective(qid){await this.sb.from("intake_questions").delete().eq("id",qid);}
  async addComment(qid,body){const {data,error}=await this.sb.from("directive_comments").insert({question_id:qid,project_id:this.pid,author_id:me.id,body}).select().single();if(error)throw error;if(me.role!=="designer")await this.sb.from("intake_questions").update({seen_by_designer:false,updated_by:me.id,updated_at:new Date().toISOString()}).eq("id",qid);return data;}
  async saveDirective(qid,patch){const row={};if("directive"in patch)row.directive=patch.directive;if("a"in patch)row.answer=patch.a;for(const k of ["updated_at","updated_by","seen_by_designer","directive_reviewed"])if(k in patch)row[k]=patch[k];await this.sb.from("intake_questions").update(row).eq("id",qid);}
  async addDocument(doc){await this.sb.from("documents").insert({project_id:this.pid,title:doc.title,kind:doc.kind,url:doc.url,note:doc.note,position:Date.now(),added_by:me.id});}
  // (documents.created_at is set by the database)
  async removeDocument(id){await this.sb.from("documents").delete().eq("id",id);}
  async addNote(n){const row={project_id:this.pid,author_id:me.id,room:n.room||"",body:n.body,images:n.images||[],read_at:me.role==="designer"?new Date().toISOString():null};const {data,error}=await this.sb.from("notes").insert(row).select().single();if(error)throw error;return{...data,replies:[]};}
  async editNote(id,body){const patch={body,edited_at:new Date().toISOString()};if(me.role!=="designer")patch.read_at=null;await this.sb.from("notes").update(patch).eq("id",id);}
  async setNoteRoom(id,room){await this.sb.from("notes").update({room}).eq("id",id);}
  async markRead(id,on){await this.sb.from("notes").update({read_at:on?new Date().toISOString():null}).eq("id",id);}
  async markIntegrated(id,on){await this.sb.from("notes").update({integrated_at:on?new Date().toISOString():null}).eq("id",id);}
  async summarize(id){const {data,error}=await this.sb.functions.invoke("summarize",{body:{note_id:id}});if(error)throw error;if(data&&data.error)throw new Error(data.error);return data.summary;}
  async setStatus(id,st){const now=new Date().toISOString();const patch={status:st,status_at:st?now:null,integrated_at:st==="integrated"?now:null};const n=project.notes.find(x=>x.id===id);if(st&&n&&!n.read_at)patch.read_at=now;await this.sb.from("notes").update(patch).eq("id",id);}
  async addReply(noteId,body){const {data,error}=await this.sb.from("note_replies").insert({note_id:noteId,project_id:this.pid,author_id:me.id,body}).select().single();if(error)throw error;return data;}
  async saveStage(st){const row={project_id:this.pid,position:st.order,title:st.title,focus:st.focus||"",description:st.desc,deliverable:st.deliverable,due:st.due?st.due.slice(0,10):null,status:st.status,standard:st.standard,fee:st.fee,hourly:!!st.hourly,payment_status:st.payment.status,payment_amount:st.payment.amount,payment_date:st.payment.date?st.payment.date.slice(0,10):null};if(st.id&&!st.id.startsWith("new"))row.id=st.id;const {error}=await this.sb.from("stages").upsert(row);if(error)throw error;}
  async deleteStage(id){await this.sb.from("stages").delete().eq("id",id);}
  async addMeetingNote(n){const {data,error}=await this.sb.from("meeting_notes").insert({project_id:this.pid,meeting_id:n.meeting_id||null,session_id:n.session_id||null,room:n.room||"",question:n.question||"",body:n.body||"",kind:n.kind||"note"}).select().single();if(error)throw error;return data;}
  async listStudioNotes(){const {data,error}=await this.sb.from("designer_notes").select("*").order("created_at",{ascending:false});if(error)throw error;return data||[];}
  async addSource(x){const {data,error}=await this.sb.from("designer_notes").insert({kind:x.kind||"",body:x.body||"",title:""}).select().single();if(error)throw error;return data;}
  async updateSource(id,patch){const {error}=await this.sb.from("designer_notes").update(patch).eq("id",id);if(error)throw error;}
  async deleteSource(id){const {error}=await this.sb.from("designer_notes").delete().eq("id",id);if(error)throw error;}
  async loadQuestions(id){
    const [{data:qs,error},{data:rs}]=await Promise.all([this.sb.from("client_questions").select("*").eq("project_id",id).order("created_at"),this.sb.from("question_replies").select("*").eq("project_id",id).order("created_at")]);
    if(error)return[];
    const paths=(rs||[]).map(x=>x.audio_path).filter(Boolean),urls={};
    if(paths.length){const {data}=await this.sb.storage.from("voice").createSignedUrls(paths,12*3600);for(const u of data||[])if(u.signedUrl)urls[u.path]=u.signedUrl;}
    return(qs||[]).map(q=>({...q,replies:(rs||[]).filter(x=>x.question_id===q.id).map(x=>({...x,audio_url:urls[x.audio_path]||null}))}));
  }
  async sendQuestions(ids){const {data,error}=await this.sb.rpc("send_questions",{p_project:this.pid,p_notes:ids});if(error)throw error;return data;}
  async takeBackQuestion(id){const {error}=await this.sb.from("client_questions").delete().eq("id",id);if(error)throw error;}
  async addQuestionReply(qid,x){
    let path=null;const v=this.sb.storage.from("voice");
    if(x.blob){const t=(x.mime||x.blob.type||"audio/webm").split(";")[0];const ext=/mp4|m4a|aac/.test(t)?"m4a":/ogg/.test(t)?"ogg":/mpeg|mp3/.test(t)?"mp3":/wav/.test(t)?"wav":"webm";path=`${this.pid}/${qid}/${Date.now()}-${uid()}.${ext}`;const {error}=await v.upload(path,x.blob,{contentType:t,upsert:false});if(error)throw error;}
    const {data,error}=await this.sb.from("question_replies").insert({question_id:qid,project_id:this.pid,author_id:me.id,body:x.body||"",audio_path:path,audio_seconds:x.secs||null}).select().single();if(error)throw error;
    let url=null;if(path){const s=await v.createSignedUrl(path,12*3600);url=s.data&&s.data.signedUrl;}
    return{...data,audio_url:url};
  }
  async markQuestionRepliesSeen(){await this.sb.rpc("mark_question_replies_seen",{p_project:this.pid});}
  async addSession(x){const {data,error}=await this.sb.from("note_sessions").insert({project_id:this.pid,kind:x.kind,title:x.title||"",at:x.at}).select().single();if(error)throw error;return data;}
  async updateSession(id,patch){const {error}=await this.sb.from("note_sessions").update(patch).eq("id",id);if(error)throw error;}
  async deleteSession(id){const a=await this.sb.from("meeting_notes").delete().eq("session_id",id);if(a.error)throw a.error;const {error}=await this.sb.from("note_sessions").delete().eq("id",id);if(error)throw error;}
  async updateMeetingNote(id,patch){const {error}=await this.sb.from("meeting_notes").update(patch).eq("id",id);if(error)throw error;}
  async deleteMeetingNote(id){const {error}=await this.sb.from("meeting_notes").delete().eq("id",id);if(error)throw error;}
  async draftFromNotes(ids){try{const {data,error}=await this.sb.functions.invoke("summarize",{body:{meeting_note_ids:ids}});if(error)throw error;if(!data||data.error||!Array.isArray(data.drafts))throw new Error((data&&data.error)||"No drafts");return data.drafts;}catch(e){console.warn("drafts",e);toast("Couldn't reach the summary service — rough drafts below");return draftsFallback(ids);}}
  async saveMeeting(m){const row={project_id:this.pid,when:m.when,where:m.where,notes:m.notes,change_request:m.change_request||null,status:m.status||"confirmed",proposed_by:m.proposed_by||null,thread:m.thread||[],options:m.options||[]};if(m.id)row.id=m.id;const {error}=await this.sb.from("meetings").upsert(row);if(error)throw error;}
  async addImage(img){await this.sb.from("architect_images").insert({project_id:this.pid,url:img.url,caption:img.caption,position:Date.now()});}
  async removeImage(id){await this.sb.from("architect_images").delete().eq("id",id);}
  async savePinterest(url,note){await this.sb.from("projects").update({pinterest_url:url,pinterest_note:note}).eq("id",this.pid);}
  async setRooms(rooms){const {error}=await this.sb.rpc("set_project_rooms",{p_project:this.pid,p_rooms:rooms});if(error)throw error;}
  async renameRoom(old,nw){const {error}=await this.sb.rpc("rename_room",{p_project:this.pid,p_old:old,p_new:nw});if(error)throw error;}
  async setEmailAlerts(on){await this.sb.from("profiles").update({email_alerts:on}).eq("id",me.id);}
  async updateProject(name,clients){const {error}=await this.sb.rpc("update_project_clients",{p_project:this.pid,p_name:name,p_client_emails:clients.map(c=>c.email),p_client_names:clients.map(c=>c.name)});if(error)throw error;}
  async createProject(name,clients){const {data,error}=await this.sb.rpc("create_project",{p_name:name,p_client_emails:clients.map(c=>c.email),p_client_names:clients.map(c=>c.name),p_intake:window.SAMPLE_PROJECT.intake.map(s=>({title:s.room||s.title,room:s.room||"",questions:[]})),p_process:window.SAMPLE_PROJECT.process,p_stages:window.SAMPLE_PROJECT.stages.map(s=>({title:s.title,focus:s.focus||"",description:s.desc,deliverable:s.deliverable,standard:s.standard,fee:s.fee,hourly:!!s.hourly})),p_rooms:window.SAMPLE_PROJECT.rooms});if(error)throw error;return data;}
}

/* ---------- derived ---------- */
const unreadNotes=()=>project.notes.filter(n=>!n.read_at&&n.author_id!==(project.designer||{}).id);
const changedAnswers=()=>project.intake.flatMap(s=>s.questions).filter(q=>q.updated_by&&q.updated_by!==(project.designer||{}).id&&!q.seen_by_designer);
const openAnswers=()=>project.intake.flatMap(s=>s.questions).filter(q=>!dirText(q));
const newRepliesForClient=()=>project.notes.filter(n=>n.author_id!==(project.designer||{}).id&&n.replies.some(r=>r.author_id===(project.designer||{}).id));
const currentStage=()=>project.stages.find(s=>s.status==="current");
const projectLink=()=>`${location.origin}${location.pathname}?p=${project.id}`;
const clientLines=()=>{const seen=new Set();const out=[];for(const m of (project.members||[]).filter(m=>m.role==="client")){seen.add((m.email||"").toLowerCase());out.push(`${m.name} <${m.email}>`);}for(const i of (project.invites||[]))if(!seen.has(i.email))out.push(`${i.name||""} <${i.email}>`.trim());return out.join("\n");};
const clientNames=()=>(project.members||[]).filter(m=>m.role==="client").map(m=>m.name).concat((project.invites||[]).filter(i=>!(project.members||[]).some(m=>(m.email||"").toLowerCase()===i.email)).map(i=>i.name||i.email)).join(" and ");
function activity(){
  const d=(project.designer||{}).id,a=[];
  for(const n of project.notes){a.push({t:`${nameOf(n.author_id)} sent a message${n.room?" · "+n.room:""}`,w:n.created_at,go:"conversation"});for(const r of n.replies)a.push({t:`${nameOf(r.author_id)} replied${n.room?" · "+n.room:""}`,w:r.created_at,go:"conversation"});}
  for(const s of project.intake)for(const q of s.questions)if(q.updated_at&&q.updated_by)a.push({t:`${nameOf(q.updated_by)} ${q.added_by?"added a directive":q.updated_by===d?"recorded a directive":"updated a directive"} · ${s.title}`,w:q.updated_at,go:"directives"});
  for(const q of sentQs())for(const x of q.replies)a.push({t:`${nameOf(x.author_id)} ${x.author_id===d?"replied about a question":"answered a question"}${q.room?" · "+q.room:""}`,w:x.created_at,go:"conversation"});
  for(const s of project.stages)if(s.payment&&s.payment.date)a.push({t:`Payment ${s.payment.status} · ${s.title}`,w:s.payment.date,go:"timeline"});
  return a.sort((x,y)=>new Date(y.w)-new Date(x.w)).slice(0,6);
}

/* ---------- rendering ---------- */
/* ---------- questions sent to clients: answered by text or voice memo ---------- */
const sentQs=()=>(project&&project.questions)||[];
const sentQ=noteId=>sentQs().find(q=>q.note_id===noteId);
const fromClient=x=>x.author_id!==(project.designer||{}).id;
const openQs=()=>sentQs().filter(q=>!q.replies.some(fromClient));
const newQReplies=()=>sentQs().flatMap(q=>q.replies).filter(x=>fromClient(x)&&!x.seen_at);
const canSendQ=n=>!!(n.question||"").trim()&&!(n.body||"").trim()&&!n.skipped&&!n.directive_id&&!sentQ(n.id);
const mmss=s=>`${Math.floor((s||0)/60)}:${String(Math.floor((s||0)%60)).padStart(2,"0")}`;
const andList=a=>a.length<2?a.join(""):a.slice(0,-1).join(", ")+" and "+a[a.length-1];
const VOICE_MAX=600;
let voice=null; // the one memo being recorded or waiting to be sent; lives outside render()
function voiceFree(){if(voice)toast("Send or discard the memo you just recorded first");return !voice;}
function voiceClear(){if(!voice)return;clearInterval(voice.timer);if(voice.stream)voice.stream.getTracks().forEach(t=>t.stop());if(voice.url)URL.revokeObjectURL(voice.url);voice=null;}
function voiceReady(blob,secs,mime){voice.blob=blob;voice.secs=secs;voice.mime=mime;voice.url=URL.createObjectURL(blob);voice.state="done";render();}
async function voiceStart(qid){
  if(!voiceFree())return;
  if(!window.MediaRecorder||!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){ui.voiceFile=true;render();toast("This browser can't record here. You can add a recording instead.");return;}
  const v=voice={qid,state:"asking",secs:0};render();
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:true});
    if(voice!==v){stream.getTracks().forEach(t=>t.stop());return;}
    v.stream=stream;
    const type=["audio/mp4;codecs=mp4a.40.2","audio/webm;codecs=opus","audio/mp4","audio/ogg;codecs=opus"].find(t=>MediaRecorder.isTypeSupported(t));
    v.rec=new MediaRecorder(stream,type?{mimeType:type,audioBitsPerSecond:64000}:{});
    const chunks=[];
    v.rec.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data);};
    v.rec.onstop=()=>{clearInterval(v.timer);stream.getTracks().forEach(t=>t.stop());if(voice!==v)return;if(!chunks.length){voiceClear();render();toast("Nothing was recorded. Try once more.");return;}voiceReady(new Blob(chunks,{type:v.rec.mimeType}),Math.max(1,Math.round((Date.now()-v.t0)/1000)),v.rec.mimeType);};
    v.rec.start(1000);v.t0=Date.now();v.state="rec";
    v.timer=setInterval(()=>{const s=(Date.now()-v.t0)/1000;const el=$("#vtime");if(el)el.textContent=mmss(s);if(s>=VOICE_MAX)voiceStop();},250);
    render();
  }catch(err){
    if(voice===v)voiceClear();ui.voiceFile=true;render();
    toast(err&&err.name==="NotAllowedError"?"The microphone is off for this page. Allow it in your browser, or add a recording.":"Couldn't reach a microphone. You can add a recording instead.");
  }
}
function voiceStop(){if(voice&&voice.rec&&voice.rec.state!=="inactive")voice.rec.stop();}
function voiceFromFile(qid,f){
  if(!f||!voiceFree())return;
  if(f.size>25*1024*1024){toast("That recording is over 25 MB. Try a shorter one.");return;}
  const v=voice={qid,state:"done",secs:0};voiceReady(f,0,f.type);
  const a=new Audio(v.url);a.onloadedmetadata=()=>{if(isFinite(a.duration)&&voice===v)v.secs=Math.round(a.duration);};
}
function qComposer(q){
  const id=q.id;
  if(voice&&voice.qid===id){
    if(voice.state==="asking")return`<div class="qcomp"><div class="vrec"><span class="muted">Allow the microphone to start…</span><button class="textlink" type="button" data-vcancel="1">Cancel</button></div></div>`;
    if(voice.state==="rec")return`<div class="qcomp"><div class="vrec"><span class="vdot"></span><span class="vtime" id="vtime">${mmss((Date.now()-voice.t0)/1000)}</span><button class="btn tiny" type="button" data-vstop="1">Stop</button><button class="textlink" type="button" data-vcancel="1">Discard</button></div></div>`;
    const busy=voice.state==="saving";
    return`<div class="qcomp"><div class="memo"><audio controls src="${voice.url}"></audio>${voice.secs?`<span class="small muted">${mmss(voice.secs)}</span>`:""}</div><div class="actions"><button class="btn tiny" type="button" data-vsend="${id}" ${busy?"disabled":""}>${busy?"Sending…":"Send voice memo"}</button>${busy?"":`<button class="textlink" type="button" data-vagain="${id}">Record again</button><button class="textlink" type="button" data-vcancel="1">Discard</button>`}</div></div>`;
  }
  return`<form class="qcomp" data-qreply="${id}"><textarea class="input" rows="1" data-qdraft="${id}" aria-label="Your answer" placeholder="${isDesigner()?"Reply…":"Type an answer…"}">${esc(ui.qDraft[id]||"")}</textarea><div class="actions"><button class="btn tiny" type="submit">Send</button><button class="btn ghost tiny" type="button" data-vstart="${id}">Record a voice memo</button>${ui.voiceFile?`<span class="btn ghost tiny filebtn">Add a recording<input type="file" accept="audio/*" data-vfile="${id}" aria-label="Add a recording"></span>`:""}</div></form>`;
}
function qReplies(q){
  if(!q.replies.length)return"";
  const d=isDesigner(),n=d&&(project.meetingNotes||[]).find(x=>x.id===q.note_id);
  return`<div class="replies">${q.replies.map(x=>`<div class="reply"><div class="rtop"><b>${esc(nameOf(x.author_id))}</b><span>${fmtStamp(x.created_at)}</span>${ui.qNew[x.id]?`<span class="tag accent">New</span>`:""}</div>${x.audio_path?(x.audio_url?`<div class="memo"><audio controls preload="none" src="${esc(x.audio_url)}"></audio>${x.audio_seconds?`<span class="small muted">${mmss(x.audio_seconds)}</span>`:""}</div>`:`<p class="small muted">Voice memo. Reload the page to play it.</p>`):""}${x.body?`<p class="rbody">${linkify(x.body)}</p>`:""}${n&&x.body&&fromClient(x)&&!(n.body||"").includes(x.body)?`<div><button class="textlink" data-quse="${x.id}" data-q="${q.id}">Save to my notes</button></div>`:""}</div>`).join("")}</div>`;
}
const byRoom=list=>{const rs=[...project.rooms,""];return rs.map(r=>({r,list:list.filter(q=>(project.rooms.includes(q.room||"")?q.room:"")===r)})).filter(g=>g.list.length);};
/* A batch of questions sent together shows in Messages as one message. */
const qBatches=()=>{const m=new Map();for(const q of sentQs()){const k=q.created_at;if(!m.has(k))m.set(k,{at:k,by:q.sent_by||(project.designer||{}).id,list:[]});m.get(k).list.push(q);}return[...m.values()];};
const qExtra=q=>ui.qOpen[q.id]||(voice&&voice.qid===q.id)?qComposer(q):`<div class="actions"><button class="textlink" data-qmore="${q.id}">${isDesigner()?"Reply":"Add to this"}</button></div>`;
const qNoteLine=q=>{const n=(project.meetingNotes||[]).find(x=>x.id===q.note_id);if(!n||!q.replies.some(fromClient))return"";return(n.body||"").trim()?`<div class="src"><span class="label">In my notes</span><p class="small">${linkify(n.body)}</p></div>`:`<form class="mans" data-qans="${n.id}"><textarea class="input small" name="body" rows="1" aria-label="My note on their answer" placeholder="My note on their answer — Enter to save"></textarea></form>`;};
function qItem(q){
  const d=isDesigner(),ans=q.replies.some(fromClient),room=q.room&&project.rooms.includes(q.room)?`<p class="label">${esc(q.room)}</p>`:"";
  const head=`<div class="quest" id="q-${q.id}">${room}<p class="qt">${linkify(q.question)}</p>${qReplies(q)}`;
  if(!d)return head+(ans?qExtra(q):qComposer(q))+`</div>`;
  return head+qNoteLine(q)+(ans?qExtra(q):`<div class="actions"><span class="small muted">No answer yet</span>${ui.qBack===q.id?`<button class="btn ghost tiny" data-qbackyes="${q.id}">Yes, take it back</button><button class="textlink" data-qbackno="1">Keep</button>`:q.replies.length?"":`<button class="textlink" data-qback="${q.id}">Take back</button>`}</div>`)+`</div>`;
}
function qBatchCard(b,list){
  const d=isDesigner(),isOpen=q=>!q.replies.some(fromClient),open=list.filter(isOpen),done=list.filter(q=>!isOpen(q)),n=list.length;
  const ri=q=>{const i=project.rooms.indexOf(q.room);return i<0?99:i;};
  const ord=d?[...done,...open]:[...[...open].sort((x,y)=>ri(x)-ri(y)),...done];
  const names=andList((project.members||[]).filter(m=>m.role==="client").map(m=>m.name.split(" ")[0]))||"the clients";
  return`<article class="note qmsg" id="qb-${list[0].id}"><div class="top"><span class="by">${esc(nameOf(b.by))}</span><span class="when">${fmtStamp(b.at)}</span><span class="when">${done.length} of ${n} answered</span></div>
    <p class="body">${d?`${n===1?"A question":n+" questions"} for ${esc(names)}. They can answer each one by typing or with a voice memo.`:`${n===1?"A question":"A few questions"} for you. Type an answer or record a voice memo, whichever is easier. One of you can answer, or both. “Not sure yet” is a fine answer too.`}</p>
    <div class="quests">${ord.map(qItem).join("")}</div></article>`;
}
/* Designer only: choose which questions from the notes to send. */
function viewQuestions(){
  const ready=(project.meetingNotes||[]).filter(canSendQ),sel=ready.filter(n=>ui.qSel[n.id]);
  const rooms=["",...project.rooms],clients=(project.members||[]).filter(m=>m.role==="client");
  const from=n=>{const m=n.meeting_id&&(project.meetings||[]).find(x=>x.id===n.meeting_id),s=n.session_id&&(project.noteSessions||[]).find(x=>x.id===n.session_id);return m?fmtDate(m.when):s?(s.title||fmtDate(s.at)):"Next meeting";};
  const mailed=clients.filter(m=>m.email_alerts).map(m=>m.name),quiet=clients.filter(m=>!m.email_alerts).map(m=>m.name);
  const row=n=>ui.noteEdit===n.id?`<form class="mnote editing" data-mnsave="${n.id}"><textarea class="input small" name="question">${esc(n.question)}</textarea><input type="hidden" name="body" value=""><div class="actions"><select class="input tiny" name="room" aria-label="Room">${rooms.map(r=>`<option value="${esc(r)}" ${(n.room||"")===r?"selected":""}>${r?esc(r):"General"}</option>`).join("")}</select><button class="btn tiny" type="submit">Save</button><button class="textlink" type="button" data-mncancel="1">Cancel</button></div></form>`
    :`<div class="qpick"><input type="checkbox" class="pcheck" id="qs-${n.id}" data-qsel="${n.id}" ${ui.qSel[n.id]?"checked":""}><label for="qs-${n.id}">${esc(n.question)}<br><span class="small muted">${esc(from(n))}</span></label><span class="mmeta"><button class="textlink" data-mnedit="${n.id}">Edit</button></span></div>`;
  return`<div class="page-head"><p class="label">Messages · Questions</p><h1>Questions for ${esc(andList(clients.map(m=>m.name.split(" ")[0]))||"the clients")}</h1><p class="lede">Choose the ones to send. They arrive as one message, and each can be answered by typing or with a voice memo.</p><div class="actions"><a class="textlink" href="#conversation">← Back to messages</a></div></div>
  <section class="section"><div class="band"><h2>From my notes</h2><span class="desc"></span>${ready.length?`<button class="textlink" id="qAll">${sel.length===ready.length?"Select none":"Select all"}</button>`:""}</div>
  ${ready.length?`${byRoom(ready).map(g=>`<h3 class="grouph">${g.r?esc(g.r):"General"}</h3><div class="quests">${g.list.map(row).join("")}</div>`).join("")}
    <div class="qbar">${ui.qAsk&&sel.length?`<p>Send ${sel.length===1?"this question":`these ${sel.length} questions`} to ${esc(andList(clients.map(m=>m.name))||"the clients")} as a message?</p><p class="small muted">Everyone gets one notification in the app, not one per question.${mailed.length?` ${esc(andList(mailed))} will also get an email.`:""}${quiet.length?` ${esc(andList(quiet))} won't get an email, because email alerts are off for them.`:""}</p><div class="actions"><button class="btn" id="qSend">Send now</button><button class="textlink" id="qAskNo">Cancel</button></div>`:`<div class="actions"><button class="btn" id="qAsk" ${sel.length?"":"disabled"}>${sel.length?`Send ${sel.length} question${sel.length>1?"s":""}`:"Choose questions to send"}</button></div>`}</div>`
    :`<p class="muted">No unanswered questions in your notes. Add one in <a class="link" href="#notes">Notes</a> and it will show here.</p>`}</section>`;
}
async function refreshQuestions(){
  if(!LIVE||!project)return;const id=project.id;
  try{const fresh=await store.loadQuestions(id);if(project&&project.id===id&&!voice&&route==="conversation"&&![...document.querySelectorAll("#app textarea")].some(t=>t.value)&&!(document.activeElement&&/^(TEXTAREA|INPUT|SELECT)$/.test(document.activeElement.tagName))&&![...document.querySelectorAll("audio")].some(a=>!a.paused)){project.questions=fresh;render();}}catch(e){console.warn("questions",e);}
}
function answerPatch(n,body){const p={body};if(isPrep(n)){const se=notesMeeting();p.kind="note";p.meeting_id=se&&se.type==="meeting"?se.id:null;p.session_id=se&&se.type==="session"?se.id:null;}return p;}
const NAV=[["home","Home"],["directives","Design directives"],["conversation","Messages"],["documents","Documents"],["timeline","Timeline"],["account","Settings"]];
const ROUTES=["projects","studio","notes","questions",...NAV.map(([k])=>k)];
let summaries=null;
function needsName(){return me&&(!me.name||(LIVE&&me.name===(me.email||"").split("@")[0]));}
function pinOk(){try{return sessionStorage.getItem("parla-studio-pin")==="ok";}catch(e){return false;}}
function renderAskPin(app){
  $("#menuBtn").hidden=true;closePops();$("#mastRight").innerHTML="";$("#foot").hidden=true;$("#projName").hidden=true;
  app.innerHTML=`<div class="signin"><div class="signin-card"><h1>PIN</h1>
  <form id="pinForm"><div class="field"><input class="input" id="pinIn" type="password" inputmode="numeric" autocomplete="one-time-code" required aria-label="PIN" placeholder="••••"></div><div class="actions"><button class="btn" type="submit">Continue</button><button class="textlink" type="button" id="pinOut">Sign out</button></div></form><p class="small muted" id="pinMsg"></p></div></div>`;
  $("#pinIn",app).focus();
  $("#pinForm",app).onsubmit=async e=>{e.preventDefault();const ok=await store.checkPin($("#pinIn",app).value.trim());if(ok){try{sessionStorage.setItem("parla-studio-pin","ok");}catch(e){}render();}else{$("#pinMsg",app).textContent="That's not it.";$("#pinIn",app).value="";}};
  $("#pinOut",app).onclick=async()=>{await store.signOut();me=null;project=null;notifs=[];render();};
}
function renderAskName(app){
  $("#menuBtn").hidden=true;closePops();$("#mastRight").innerHTML="";$("#foot").hidden=true;$("#projName").hidden=true;
  app.innerHTML=`<div class="signin"><div class="signin-card"><h1>Name</h1>
  <form id="nameForm"><div class="field"><input class="input" id="myname" required autocomplete="given-name" placeholder="Your name" aria-label="Name"></div><div class="actions"><button class="btn" type="submit">Save</button></div></form></div></div>`;
  $("#nameForm",app).onsubmit=async e=>{e.preventDefault();const n=$("#myname",app).value.trim();if(!n)return;await store.setMyName(n);me.name=n;const m=(project&&project.members||[]).find(x=>x.id===me.id);if(m)m.name=n;render();};
}
function render(){
  const app=$("#app");
  if(!me){renderSignIn(app);return;}
  if(needsName()){renderAskName(app);return;}
  if(isDesigner()&&LIVE&&!pinOk()){renderAskPin(app);return;}
  if(isDesigner()&&route==="studio"){renderStudioNotes(app);return;}
  if(isDesigner()&&(route==="projects"||!project)){renderDashboard(app);return;}
  if(!project){renderNoProject(app);return;}
  if(route==="questions"&&!isDesigner()){location.hash="conversation";return;}
  renderNav();
  $("#foot").hidden=false;$("#footProject").textContent=project.name;
  const views={home:viewHome,documents:viewDocuments,directives:viewDirectives,conversation:viewConversation,questions:isDesigner()?viewQuestions:viewConversation,timeline:viewTimeline,meeting:viewTimeline,account:viewSettings,notes:isDesigner()?viewMeetingNotes:viewHome};
  app.innerHTML=`<div class="view">${(views[route]||viewHome)()}</div>`;
  bind(app);
  if(route==="notes"&&ui.focusNote){const which=ui.focusNote;ui.focusNote=false;const t=$(which==="pa"?"#prepA":which==="pq"?"#prepQ":which==="q"?"#noteQ":"#noteIn")||$("#prepQ");if(t)t.focus();}
  if(ui.jumpNote&&route==="conversation"){const el=$("#note-"+ui.jumpNote);ui.jumpNote=null;if(el){el.scrollIntoView({block:"center"});const nid=el.id.slice(5);const ta=$("#td-"+nid);if(ta){ta.focus();fillSummary(nid);}}}
  renderPreviewBar();
  if(ui.jump){const el=document.getElementById(ui.jump);ui.jump=null;if(el)setTimeout(()=>el.scrollIntoView({block:"start"}),30);}
}
const ICONS={
  msg:`<svg viewBox="0 0 24 24"><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H9l-4.5 3.5V17H6.5A2.5 2.5 0 0 1 4 14.5z"/></svg>`,
  bell:`<svg viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20a2 2 0 0 0 4 0"/></svg>`
};
function closePops(){$("#menuPop").hidden=true;$("#bellPop").hidden=true;}
document.addEventListener("click",e=>{if(!e.target.closest(".pop,#menuBtn,#bellBtn"))closePops();});
function renderNav(){
  const nav=$("#nav");$("#menuBtn").hidden=false;
  nav.innerHTML=(isDesigner()?`<a href="#projects" class="${route==="projects"?"active":""}">All projects</a><a href="#studio" class="${route==="studio"?"active":""}">Studio notes</a>`:"")+NAV.filter(([k])=>k!=="questions"||isDesigner()||sentQs().length).map(([k,l])=>{
    let c="";if(k==="questions"){const x=isDesigner()?newQReplies().length:openQs().length;if(x)c=x;}
    if(isDesigner()){if(k==="conversation"&&(unreadNotes().length+newQReplies().length))c=unreadNotes().length+newQReplies().length;if(k==="directives"&&changedAnswers().length)c=changedAnswers().length;}
    else{const nm=notifs.filter(n=>!n.seen_at&&(n.link||"")==="#conversation").length;if(k==="conversation"&&nm)c=nm;if(k==="directives"&&openAnswers().length)c=openAnswers().length;}
    return`<a href="#${k}" class="${route===k?"active":""}">${l}${c?`<span class="count">${c}</span>`:""}</a>${k==="conversation"&&isDesigner()?`<a href="#notes" class="${route==="notes"?"active":""}">Notes</a>`:""}`;}).join("");
  $("#menuBtn").onclick=e=>{e.stopPropagation();const p=$("#menuPop");const open=p.hidden;closePops();p.hidden=!open;};
  $(".wordmark").href=isDesigner()?"#projects":"#home";
  const pn=$("#projName");if(pn){pn.textContent=isDesigner()&&project&&route!=="projects"&&route!=="studio"?project.name:"";pn.hidden=!pn.textContent;}
  nav.querySelectorAll("a").forEach(a=>a.addEventListener("click",closePops));
  const r=$("#mastRight");
  const convCount=isDesigner()?unreadNotes().length+newQReplies().length:notifs.filter(n=>!n.seen_at&&(n.link||"")==="#conversation").length;
  const newN=notifs.filter(n=>!n.seen_at).length;
  r.innerHTML=`<a class="icon-btn" href="#conversation" aria-label="Messages">${ICONS.msg}${convCount?`<span class="badge">${convCount}</span>`:""}</a>
    <button class="icon-btn" id="bellBtn" aria-label="Notifications">${ICONS.bell}${newN?`<span class="badge">${newN}</span>`:""}</button>`;
  $("#bellBtn",r).onclick=async e=>{e.stopPropagation();const p=$("#bellPop");const open=p.hidden;closePops();if(!open)return;renderBell();p.hidden=false;};
}
function renderBell(){
  const p=$("#bellPop");
  const list=notifs.slice(0,20);
  p.innerHTML=`<div class="head"><span class="label">Notifications</span>${list.some(n=>!n.seen_at)?`<button class="textlink" id="seenAll">Mark all read</button>`:""}</div>
  <div class="items">${list.map(n=>`<button class="notif ${n.seen_at?"":"new"}" data-nid="${n.id}" data-link="${esc(n.link||"#home")}"><span class="s">${n.seen_at?"":`<span class="dot"></span>`}${esc(n.subject)}</span><span class="b">${esc(n.body)}</span><span class="w">${fmtStamp(n.created_at)}</span></button>`).join("")||`<p class="empty">Nothing yet.</p>`}</div>`;
  p.querySelectorAll("[data-nid]").forEach(b=>b.onclick=async()=>{const n=notifs.find(x=>x.id===b.dataset.nid);if(n&&!n.seen_at){n.seen_at=new Date().toISOString();await store.markNotifSeen(n.id);}closePops();let h=(b.dataset.link||"#home").replace(/^#/,"");if(h==="meeting"){ui.jump="meeting";h="timeline";}if(h===route)render();else location.hash=h;});
  const sa=$("#seenAll",p);if(sa)sa.onclick=async()=>{for(const n of notifs)if(!n.seen_at){n.seen_at=new Date().toISOString();}await store.markAllNotifsSeen();renderNav();renderBell();};
}
function renderPreviewBar(){
  const bar=$("#previewBar");
  if(LIVE){bar.hidden=true;return;}
  bar.hidden=false;
  const fixed=!!cfg.PREVIEW_AS;
  bar.innerHTML=`<span>Preview · sample data</span><span class="spacer"></span><span>${fixed?`${me.role==="designer"?"Your side":"Client side"} · ${esc(me.name)}`:"Viewing as"}</span>${fixed?"":project.members.map(m=>`<button class="chip ${m.id===me.id?"on":""}" data-user="${m.id}">${esc(m.name)}</button>`).join("")}<button class="chip" id="resetSample">Reset sample</button>`;
  bar.querySelectorAll("[data-user]").forEach(b=>b.onclick=async()=>{me=store.switchUser(b.dataset.user);ui.editing={};notifs=await store.loadNotifs();render();});
  $("#resetSample",bar).onclick=()=>{const r=store.reset();me=r.me;project=r.project;render();toast("Sample data reset");};
}
function renderSignIn(app){
  $("#menuBtn").hidden=true;closePops();$("#mastRight").innerHTML="";$("#foot").hidden=true;$("#previewBar").hidden=true;$("#projName").hidden=true;
  app.innerHTML=`<div class="signin"><div class="signin-card">
    <p class="label">Private</p>
    <h1>Welcome.</h1>
    <form id="signinForm"><div class="field"><label for="email">Email</label><input class="input" id="email" type="email" required autocomplete="email" placeholder="you@example.com"></div>
    <div class="actions"><button class="btn" type="submit">Sign in</button></div></form>
    <p class="small muted" id="signinMsg"></p></div></div>`;
  $("#signinForm",app).onsubmit=async e=>{e.preventDefault();const email=$("#email",app).value.trim().toLowerCase();$("#signinMsg",app).textContent="";const r=await store.signInEmail(email);if(!r.ok)$("#signinMsg",app).textContent=r.error;};
}
/* ---------- studio notes: the designer's own notebook, across all projects ---------- */
let studioNotes=null;
const CAT_DEFAULT=["Products","Vendors","Contractors"];
const CAT_OLD={product:"Products",vendor:"Vendors",contractor:"Contractors",other:""};
const catOf=x=>x.kind in CAT_OLD?CAT_OLD[x.kind]:(x.kind||"");
const textOf=x=>[x.title,x.contact,x.link,x.body].filter(t=>t&&t.trim()).join("\n");
const SN_SET="__settings";
const snSettingsRow=()=>(studioNotes||[]).find(x=>x.kind===SN_SET);
const snReal=()=>(studioNotes||[]).filter(x=>x.kind!==SN_SET);
function snSaved(){const r=snSettingsRow();if(!r)return null;try{const c=JSON.parse(r.body).cats;return Array.isArray(c)?c:null;}catch(e){return null;}}
function studioCats(){const set=[...(snSaved()||CAT_DEFAULT)];for(const c of [...snReal().map(catOf),...ui.snExtra])if(c&&!set.includes(c))set.push(c);return set;}
async function snSaveCats(cats){const body=JSON.stringify({cats});const r=snSettingsRow();if(r){await store.updateSource(r.id,{body});r.body=body;}else{const x=await store.addSource({kind:SN_SET,body});if(LIVE)studioNotes.push(x);}ui.snExtra=[];}
function catSelect(attr,cur,cats){return`<select class="input tiny catsel ${cur?"":"none"}" ${attr} aria-label="Category"><option value="">No category</option>${cats.map(c=>`<option value="${esc(c)}" ${c===cur?"selected":""}>${esc(c)}</option>`).join("")}<option value="__new">New category…</option></select>`;}
async function renderStudioNotes(app){
  renderNav();$("#foot").hidden=false;$("#footProject").textContent="Studio notes";
  if(!studioNotes){app.innerHTML=`<div class="view"><div class="page-head"><p class="label">Studio · Only you see these</p><h1>Notes</h1></div></div>`;try{studioNotes=await store.listStudioNotes();}catch(e){studioNotes=[];toast("Couldn't load notes: "+e.message);}if(route!=="studio")return;}
  const cats=studioCats(),list=snReal().sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
  const newCat=id=>`<span class="newcat" data-sncatnew="${id}"><input class="input tiny" placeholder="Category name"><button class="btn tiny" type="button" data-sncatok="${id}">Add</button><button class="textlink" type="button" data-sncatcancel="1">Cancel</button></span>`;
  const row=x=>ui.snEdit===x.id?`<form class="mnote editing" data-snsave="${x.id}"><textarea class="input" name="body" rows="4">${esc(textOf(x))}</textarea><div class="actions">${catSelect(`name="cat"`,catOf(x),cats).replace('<option value="__new">New category…</option>',"")}<input class="input tiny" type="date" name="date" value="${toLocalInput(x.created_at).slice(0,10)}" aria-label="Date"><button class="btn tiny" type="submit">Save</button><button class="textlink" type="button" data-sncancel="1">Cancel</button><button class="textlink" type="button" data-sndel="${x.id}">Remove</button></div></form>`
    :`<div class="mnote snote"><div class="mtext"><p class="snbody">${linkify(textOf(x))}</p><p class="mq">${fmtDate(x.created_at)}</p></div><span class="mmeta">${ui.snNewFor===x.id?newCat(x.id):catSelect(`data-sncat="${x.id}"`,catOf(x),cats)}<button class="textlink" data-snedit="${x.id}">Edit</button></span></div>`;
  const groups=[...cats,""].map(c=>({c,list:list.filter(x=>catOf(x)===c)})).filter(g=>g.list.length);
  app.innerHTML=`<div class="view">
    <div class="page-head"><p class="label">Studio · Only you see these</p><h1>Notes</h1></div>
    <section class="section notetake">
      <form id="snAdd" class="noteadd"><div class="noteaddrow"><textarea class="input" id="snIn" rows="3" placeholder="A number, a product, something to remember — press Enter to save"></textarea><button class="btn tiny" type="submit">Add</button></div></form>
      <div class="chips"><span class="label chiplabel">Category</span><button class="chip ${ui.snCat===""?"on":""}" data-sncatnext="">None</button>${cats.map(c=>`<button class="chip ${ui.snCat===c?"on":""}" data-sncatnext="${esc(c)}">${esc(c)}</button>`).join("")}${ui.snNewFor==="next"?newCat("next"):`<button class="chip" data-sncatadd="1">+ New</button>`}<button class="textlink" id="snManage">${ui.snManage?"Done":"Edit categories"}</button></div>
      ${ui.snManage?`<div class="catmanage">${cats.map((c,i)=>`<div class="catrow" data-catrow="${i}"><input class="input tiny" value="${esc(c)}" aria-label="Category name"><button class="btn ghost tiny" type="button" data-catrename="${i}">Rename</button><button class="textlink" type="button" data-catdel="${i}">Delete</button></div>`).join("")}<p class="small muted">Deleting a category keeps its notes; they move to No category.</p></div>`:""}
    </section>
    ${list.length?`<section class="section"><div class="band"><h2>Saved</h2><span class="desc"></span><div class="chips sortchips"><button class="chip ${ui.snSort==="date"?"on":""}" data-snsort="date">By date</button><button class="chip ${ui.snSort==="cat"?"on":""}" data-snsort="cat">By category</button></div></div>
      ${ui.snSort==="cat"?groups.map(g=>`<h3 class="grouph">${g.c?esc(g.c):"No category"}</h3><div class="mnotes">${g.list.map(row).join("")}</div>`).join(""):`<div class="mnotes">${list.map(row).join("")}</div>`}</section>`:""}
  </div>`;
  const rerender=(focus)=>{const keep=($("#snIn")||{}).value||"";renderStudioNotes(app).then(()=>{const t=$("#snIn");if(t){t.value=keep;if(focus)t.focus();}});};
  const setCat=async(id,cat)=>{try{await store.updateSource(id,{kind:cat});const x=studioNotes.find(r=>r.id===id);if(x)x.kind=cat;}catch(err){toast("Couldn't save: "+err.message);}};
  const ta=$("#snIn",app);const add=async()=>{const body=ta.value.trim();if(!body)return;ta.value="";try{const x=await store.addSource({kind:ui.snCat,body});if(LIVE)studioNotes.unshift(x);rerender(true);}catch(err){ta.value=body;toast("Couldn't save: "+err.message);}};
  $("#snAdd",app).onsubmit=e=>{e.preventDefault();add();};
  ta.onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();add();}};
  app.querySelectorAll("[data-sncatnext]").forEach(b=>b.onclick=()=>{ui.snCat=b.dataset.sncatnext;rerender(true);});
  app.querySelectorAll("[data-sncatadd]").forEach(b=>b.onclick=()=>{ui.snNewFor="next";const keep=ta.value;renderStudioNotes(app).then(()=>{$("#snIn").value=keep;const i=$(".newcat input");if(i)i.focus();});});
  app.querySelectorAll("[data-sncatcancel]").forEach(b=>b.onclick=()=>{ui.snNewFor=null;rerender();});
  const okCat=async wrap=>{const name=wrap.querySelector("input").value.trim();if(!name)return;const id=wrap.dataset.sncatnew;if(!cats.includes(name)){try{await snSaveCats([...cats,name]);}catch(err){ui.snExtra.push(name);}}ui.snNewFor=null;if(id==="next"){ui.snCat=name;rerender(true);}else{await setCat(id,name);rerender();}};
  app.querySelectorAll("[data-sncatnew]").forEach(w=>{w.querySelector("[data-sncatok]").onclick=()=>okCat(w);w.querySelector("input").onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();okCat(w);}};});
  app.querySelectorAll("[data-sncat]").forEach(sel=>sel.onchange=async()=>{const id=sel.dataset.sncat;if(sel.value==="__new"){ui.snNewFor=id;const keep=ta.value;renderStudioNotes(app).then(()=>{$("#snIn").value=keep;const i=$(".newcat input");if(i)i.focus();});return;}await setCat(id,sel.value);rerender();});
  const mg=$("#snManage",app);if(mg)mg.onclick=()=>{ui.snManage=!ui.snManage;rerender();};
  const moveNotes=async(from,to)=>{for(const x of snReal().filter(r=>catOf(r)===from)){await store.updateSource(x.id,{kind:to});x.kind=to;}};
  app.querySelectorAll("[data-catrename]").forEach(b=>b.onclick=async()=>{const i=+b.dataset.catrename,old=cats[i],nw=app.querySelector(`[data-catrow="${i}"] input`).value.trim();if(!nw||nw===old)return;if(cats.includes(nw)){toast("That category already exists");return;}try{await moveNotes(old,nw);await snSaveCats(cats.map(c=>c===old?nw:c));if(ui.snCat===old)ui.snCat=nw;rerender();toast("Renamed");}catch(err){toast("Couldn't rename: "+err.message);}});
  app.querySelectorAll("[data-catdel]").forEach(b=>b.onclick=async()=>{const old=cats[+b.dataset.catdel];try{await moveNotes(old,"");await snSaveCats(cats.filter(c=>c!==old));if(ui.snCat===old)ui.snCat="";rerender();toast("Deleted");}catch(err){toast("Couldn't delete: "+err.message);}});
  app.querySelectorAll("[data-snsort]").forEach(b=>b.onclick=()=>{ui.snSort=b.dataset.snsort;rerender();});
  app.querySelectorAll("[data-snedit]").forEach(b=>b.onclick=()=>{ui.snEdit=b.dataset.snedit;ui.snNewFor=null;rerender();});
  app.querySelectorAll("[data-sncancel]").forEach(b=>b.onclick=()=>{ui.snEdit=null;rerender();});
  app.querySelectorAll("[data-snsave]").forEach(f=>f.onsubmit=async e=>{e.preventDefault();const id=f.dataset.snsave;const body=f.elements.body.value.trim();if(!body)return;const x=studioNotes.find(r=>r.id===id);const patch={body,title:"",contact:"",link:"",kind:f.elements.cat.value};const dv=f.elements.date.value;if(dv&&dv!==toLocalInput(x.created_at).slice(0,10))patch.created_at=new Date(dv+"T12:00").toISOString();try{await store.updateSource(id,patch);Object.assign(x,patch);ui.snEdit=null;rerender();}catch(err){toast("Couldn't save: "+err.message);}});
  app.querySelectorAll("[data-sndel]").forEach(b=>b.onclick=async()=>{const id=b.dataset.sndel;try{await store.deleteSource(id);if(LIVE)studioNotes=studioNotes.filter(r=>r.id!==id);ui.snEdit=null;rerender();}catch(err){toast("Couldn't remove: "+err.message);}});
  renderPreviewBar();
}
async function renderDashboard(app){
  renderNav();
  $("#foot").hidden=false;$("#footProject").textContent="All projects";
  if(!summaries){app.innerHTML=`<div class="view"><div class="page-head"><p class="label">Studio</p><h1>Hello, ${esc(me.name.split(" ")[0])}.</h1></div></div>`;summaries=await store.listProjects();if(route!=="projects")return;}
  const list=summaries;
  const attn=p=>{const a=[];if(p.unread)a.push(`${p.unread} unread`);if(p.changed)a.push(`${p.changed} directive${p.changed>1?"s":""} changed`);if(p.meeting_request)a.push("meeting to confirm");if(p.payment_requested)a.push(`${p.payment_requested} payment${p.payment_requested>1?"s":""} requested`);return a;};
  const needs=list.filter(p=>attn(p).length).length;
  app.innerHTML=`<div class="view">
    <div class="page-head"><p class="label">Studio</p><h1 class="big">Hello, ${esc(me.name.split(" ")[0])}.</h1><p class="lede">${list.length?(needs?`${needs===1?"One project needs":needs+" projects need"} you.`:"Nothing waiting on you."):"No projects yet."}</p></div>
    <section class="section"><div class="band"><h2>Projects</h2><span class="desc"></span><a class="btn ghost tiny" href="#studio">Studio notes</a></div>
    <div class="dash">${list.map(p=>{const a=attn(p);return`<a class="proj ${a.length?"needs":""}" href="#home" data-open="${p.id}">
      <div class="ptop"><h3>${esc(p.name)}</h3>${a.length?`<span class="tag accent">${a.length===1?a[0]:a.length+" things"}</span>`:""}</div>
      ${p.clients?`<p class="small muted">${esc(p.clients)}</p>`:""}
      <div class="pgrid">
        <div class="kv"><span class="label">Stage</span><span class="v">${esc(p.stage||"—")}${p.stage_due?`<br><span class="small muted">${fmtLong(p.stage_due)}</span>`:""}</span></div>
        <div class="kv"><span class="label">Next meeting</span><span class="v">${p.meeting?`${fmtWeek(p.meeting)}<br><span class="small muted">${fmtTime(p.meeting)}${p.meeting_request?" · waiting on you":""}</span>`:"—"}</span></div>
        <div class="kv"><span class="label">Last activity</span><span class="v">${p.last_activity?fmtStamp(p.last_activity):"—"}</span></div>
      </div>
      ${a.length>1?`<p class="small" style="color:var(--accent)">${a.join(" · ")}</p>`:""}
    </a>`;}).join("")}</div>
    <div class="actions"><button class="btn ghost" id="newProjBtn">Start a project</button></div></section>
    <div id="newProjWrap" hidden></div>
  </div>`;
  app.querySelectorAll("[data-open]").forEach(a=>a.onclick=async e=>{e.preventDefault();project=await store.loadProject(a.dataset.open);summaries=null;ui.room="all";ui.sort="recent";ui.notesMeeting=null;ui.noteRoom="";ui.notesDrafts=null;ui.toDir={};ui.meetingEdit=false;ui.meetReply=false;ui.meetHist=false;location.hash="home";if(route==="home")render();});
  $("#newProjBtn",app).onclick=()=>{const w=$("#newProjWrap",app);w.hidden=false;renderNewProjectForm(w);w.scrollIntoView({behavior:"smooth",block:"start"});};
  renderPreviewBar();
}
function renderNewProjectForm(w){
  w.innerHTML=`<section class="section"><div class="band"><h2>New project</h2><p class="desc">Starts with your standard stages, intake questions and rooms. Nobody is emailed by this.</p></div>
  <form id="newProj" class="row" style="max-width:560px"><div class="field"><label for="pname">Project name</label><input class="input" id="pname" required placeholder="The Nguyens' kitchen"></div>
  <div class="field"><label for="pemails">Clients, one per line, as Name &lt;email&gt;</label><textarea class="input" id="pemails" required placeholder="Brook &lt;brook@example.com&gt;&#10;Evan &lt;evan@example.com&gt;"></textarea></div>
  <div class="actions"><button class="btn" type="submit">Create project</button></div></form></section>`;
  $("#newProj",w).onsubmit=async e=>{e.preventDefault();const name=$("#pname",w).value.trim();const clients=$("#pemails",w).value.split(/[\n,]/).map(s=>s.trim()).filter(Boolean).map(s=>{const m=s.match(/^(.*?)\s*<([^>]+)>$/);return m?{name:m[1].trim(),email:m[2].trim().toLowerCase()}:{name:"",email:s.toLowerCase()};});try{const id=await store.createProject(name,clients);project=await store.loadProject(id);summaries=null;location.hash="home";render();toast("Project created");}catch(err){toast("Couldn't create: "+err.message);}};
}
function renderNoProject(app){
  $("#menuBtn").hidden=true;closePops();$("#foot").hidden=true;$("#projName").hidden=true;
  $("#mastRight").innerHTML=`<span class="who">${esc(me.name)} · <button id="signout">Sign out</button></span>`;
  $("#signout").onclick=async()=>{await store.signOut();me=null;render();};
  if(!isDesigner()){app.innerHTML=`<div class="signin"><div class="signin-card"><h1>Almost.</h1><p class="lede">You're signed in, but no project is linked to this email yet. ${esc(DESIGNER_NAME)} can add you from her side — if you expected to be here, tell her which email you used.</p></div></div>`;return;}
  app.innerHTML=`<div class="view"><div class="page-head"><p class="label">New project</p><h1>Start a project.</h1><p class="lede">Give it a name and the clients. It starts with your standard stages, intake questions and rooms, which you can edit after. Nobody is emailed by this; clients only hear about Studio when you tell them.</p></div>
  <form id="newProj" class="row" style="max-width:560px"><div class="field"><label for="pname">Project name</label><input class="input" id="pname" required placeholder="Brook and Evan's home"></div>
  <div class="field"><label for="pemails">Clients, one per line, as Name &lt;email&gt;</label><textarea class="input" id="pemails" required placeholder="Brook &lt;brook@example.com&gt;&#10;Evan &lt;evan@example.com&gt;"></textarea></div>
  <div class="actions"><button class="btn" type="submit">Create project</button></div></form></div>`;
  $("#newProj",app).onsubmit=async e=>{e.preventDefault();const name=$("#pname",app).value.trim();const clients=$("#pemails",app).value.split(/[\n,]/).map(s=>s.trim()).filter(Boolean).map(s=>{const m=s.match(/^(.*?)\s*<([^>]+)>$/);return m?{name:m[1].trim(),email:m[2].trim().toLowerCase()}:{name:"",email:s.toLowerCase()};});try{const id=await store.createProject(name,clients);project=await store.loadProject(id);route="home";location.hash="home";render();toast("Project created");}catch(err){toast("Couldn't create: "+err.message);}};
}

/* ---------- views ---------- */
function viewHome(){
  const d=isDesigner(),cs=currentStage(),m=project.meeting;
  const firstName=me.name.split(" ")[0];
  const unread=unreadNotes().length,changed=changedAnswers().length,open=openAnswers().length,replied=newRepliesForClient().length;
  const req=meetWaitingOnMe(m);
  const unsorted=project.notes.filter(n=>!n.room).length;
  let lede,cards;
  if(d){
    const needs=[];if(unread)needs.push(`${unread} unread message${unread>1?"s":""}`);if(changed)needs.push(`${changed} directive${changed>1?"s":""} changed`);if(req)needs.push("a meeting to confirm");const nq=newQReplies().length;if(nq)needs.push(`${nq} new answer${nq>1?"s":""} to your questions`);if(unsorted)needs.push(`${unsorted} under Other`);
    lede=`${needs.length?`Needs you: ${needs.join(", ")}.`:"Nothing waiting on you."} ${cs?`${esc(cs.title)} is the current stage${cs.due?`, due ${fmtLong(cs.due)}`:""}.`:""}`;
    cards=[
      ["conversation","Messages",`${nq?`${nq} new answer${nq>1?"s":""} to your questions · `:""}${unread?unread+" unread":"Nothing unread"}${project.notes.some(n=>n.author_id!==(project.designer||{}).id&&!noteStatus(n))?" · some not yet marked":""}`,(unread+nq)||""],
      ["directives","Design directives",changed?`${changed} changed or added by the clients`:"Nothing new since you last looked",changed||""],
      ["timeline","Timeline",`${cs?cs.title+" now":"Stages and payments"}${m?` · ${meetStatus(m)==="confirmed"?"next meeting":"meeting proposed for"} ${fmtDate(m.when)}`:""}${req?" · waiting on you":""}${project.stages.some(s=>s.payment.status==="requested")?" · payment requested":""}`,req?"!":""],
      ["documents","Documents",`Process, fees, mood board, drawings`,""]
    ];
  }else{
    lede=`${cs?`Now in the <b>${esc(cs.title.toLowerCase())}</b> stage.`:""} ${m?(req?(meetOpts(m).length?`${esc(DESIGNER_NAME)} offered a few times for the next meeting — pick one below.`:`${esc(DESIGNER_NAME)} proposed a meeting for ${fmtWeek(m.when)} at ${fmtTime(m.when)} — confirm below.`):meetStatus(m)==="confirmed"?`Next meeting ${fmtWeek(m.when)} at ${fmtTime(m.when)}.`:""):""} ${open?`${open} directive${open>1?"s":""} still open.`:""}${openQs().length?` ${esc(DESIGNER_NAME)} sent you ${openQs().length===1?"a question":openQs().length+" questions"}, waiting in Messages.`:""}`;
    cards=[
      ["conversation","Messages",`${openQs().length?`${openQs().length} question${openQs().length>1?"s":""} from ${esc(DESIGNER_NAME)} to answer · `:""}New thoughts, photos and questions, whenever they come${replied?` · ${replied} with replies from ${esc(DESIGNER_NAME)}`:""}`,(replied+openQs().length)||""],
      ["directives","Design directives",`How you live and what you need from each room — change or add to it any time`,open||""],
      ["timeline","Timeline",`${cs?cs.title+" now":"Stages, meetings and payments"}${m?` · ${meetStatus(m)==="confirmed"?"next meeting":"meeting proposed for"} ${fmtDate(m.when)}`:""}${project.stages.some(s=>s.payment.status==="requested")?" · payment requested":""}`,project.stages.some(s=>s.payment.status==="requested")?"!":""],
      ["documents","Documents",`Fees and process, the Pinterest board, the architect's drawings`,""]
    ];
  }
  return`<div class="page-head"><p class="label">${esc(project.name)}</p><h1 class="big">Hello, ${esc(firstName)}.</h1><p class="lede">${lede}</p></div>
  <div class="home-grid ${d?"":"one"}">
    <div class="cards">${cards.map(([k,t,s,n])=>`<a class="card" href="#${k}"><h3>${t}</h3><p class="sub">${s}</p><span class="side">${n?`<span class="tag accent">${n}</span>`:""}<span class="arrow">→</span></span></a>`).join("")}</div>
    <div class="statline">${d?`<div class="switchrow"><span class="label">Project</span>${ui.projEdit?`<form id="projForm" class="row"><div class="field"><label for="pjName">Name</label><input class="input" id="pjName" value="${esc(project.name)}" required></div><div class="field"><label for="pjClients">Clients, one per line, as Name &lt;email&gt;</label><textarea class="input" id="pjClients">${esc(clientLines())}</textarea></div><div class="field"><label for="pjRooms">Spaces, one per line</label><textarea class="input" id="pjRooms">${esc(project.rooms.join("\n"))}</textarea></div><div class="actions"><button class="btn tiny" type="submit">Save</button><button class="textlink" type="button" id="projCancel">Cancel</button></div><p class="small muted">Nobody is emailed by this.</p></form>`:`<p>${esc(project.name)}</p><p class="small muted">${esc(clientNames()||"No clients yet")}</p><div class="actions"><button class="textlink" id="projEdit">Edit name or clients</button><button class="textlink" id="copyLink">Copy project link</button></div><p class="small muted" id="projLink" hidden>${esc(projectLink())}</p>`}</div><p class="label">Recently</p><div class="activity">${activity().map(a=>`<a class="act" href="#${a.go}"><span class="t">${esc(a.t)}</span><span class="w">${fmtStamp(a.w)}</span></a>`).join("")||`<p class="muted small">Nothing yet.</p>`}</div>`:""}</div>
  </div>
  ${meetingBlock()}`;
}

function viewDocuments(){
  const d=isDesigner();
  const docs=[...project.documents].sort((a,b)=>new Date(b.created_at||0)-new Date(a.created_at||0));
  return`<div class="page-head"><p class="label">Documents</p><h1>Your documents</h1></div>
  <section class="section">
    <div class="cards">${docs.map(doc=>`<${doc.url?`a href="${esc(doc.url)}" target="_blank" rel="noopener"`:"div"} class="card"><h3>${esc(doc.title)}</h3><p class="sub">${esc(doc.note)}${doc.added_by&&doc.added_by!==(project.designer||{}).id?` · added by ${esc(nameOf(doc.added_by))}`:""}${d||doc.added_by===me.id?` · <button class="textlink" data-rmdoc="${doc.id}">remove</button>`:""}</p><span class="side"><span class="small muted">${doc.created_at?"Added "+fmtLong(doc.created_at):""}</span><span class="tag quiet">${esc(doc.kind||"Link")}</span>${doc.url?"":`<span class="small muted">Coming</span>`}</span></${doc.url?"a":"div"}>`).join("")||`<p class="muted" style="padding:22px 0">Nothing here yet.</p>`}</div>
    ${`<form id="docForm" class="editbox" style="max-width:560px"><p class="label">Add a document</p><div class="row two"><div class="field"><label>Title</label><input class="input" id="docTitle" required placeholder="Signed agreement"></div><div class="field"><label>Type</label><input class="input" id="docKind" placeholder="PDF, Mood board, Drawings, Link"></div></div><div class="field"><label>Link (or upload a file)</label><input class="input" id="docUrl" placeholder="https://…"></div><div class="field"><label>One line about it</label><input class="input" id="docNote"></div><div class="actions"><span class="btn ghost tiny filebtn">Choose file<input type="file" id="docFile"></span><span class="small muted" id="docName"></span><button class="btn tiny" type="submit">Add</button></div></form>`}
  </section>`;
}

function dirText(q){return (q.directive||"").trim();}
/* Conversations in a room that have not become a directive yet. */
function otherConvs(sec){
  const linked=new Set(project.intake.flatMap(x=>x.questions).map(q=>q.source_note_id).filter(Boolean));
  return project.notes.filter(n=>n.room===sec.room&&!linked.has(n.id)&&noteStatus(n)!=="directive");
}
/* Put the ready summary into an open "Make a directive" box, fetching one if it isn't ready yet. */
async function fillSummary(id){
  const n=project.notes.find(x=>x.id===id);const ta=$("#td-"+id);
  if(!n||!ta||(n.summary&&!n.summary_stale))return;
  const draft=ta.value;
  try{const sum=await store.summarize(id);n.summary=sum;n.summary_stale=false;const now=$("#td-"+id),hint=$("#tdhint-"+id);if(now&&now.value===draft)now.value=sum;if(hint)hint.textContent="A few sentences from the conversation. Edit before adding.";}
  catch(e){const hint=$("#tdhint-"+id);if(hint)hint.textContent="Couldn't reach the summary service — this is a rough draft. Edit before adding.";}
}
function convSummary(n){return n.summary&&!n.summary_stale?n.summary:suggestDirective(n);}
function viewDirectives(){
  const d=isDesigner(),did=(project.designer||{}).id;
  const convCount=room=>project.notes.filter(n=>n.room===room).length;
  const changedIn=s=>s.questions.filter(q=>q.updated_by&&q.updated_by!==did&&!q.seen_by_designer).length;
  const toReview=project.intake.flatMap(s=>s.questions).filter(q=>dirText(q)&&!q.directive_reviewed).length;
  if(d&&ui.review)return viewReview();
  return`<div class="page-head"><p class="label">Design directives</p><h1>How you live, and what you need from this house.</h1>${d?"":`<p class="lede">Clarify any of these, change one when you understand it better, or add your own.</p>`}
  ${d?`<div class="actions">${toReview?`<button class="btn ghost tiny" id="reviewBtn">Review the first meeting</button>`:""}<a class="btn ghost tiny" href="#notes">Meeting notes</a></div>`:""}</div>
  <div class="chips" id="jump">${project.intake.map(s=>`<button class="chip ${changedIn(s)?"accent":""}" data-jump="sec-${s.id}">${esc(s.room||s.title)}</button>`).join("")}</div>
  ${project.intake.map(s=>`<section class="section qa-section" id="sec-${s.id}"><div class="band">${d&&ui.roomEdit===s.room?`<form class="row" data-roomrename="${esc(s.room)}" style="max-width:420px"><div class="field"><input class="input" id="rn-${s.id}" value="${esc(s.room)}" required aria-label="Space name"></div><div class="actions"><button class="btn tiny" type="submit">Save</button><button class="textlink" type="button" id="roomCancel">Cancel</button>${!s.questions.length?`<button class="textlink" type="button" data-roomdel="${esc(s.room)}">Remove</button>`:""}</div></form>`:`<h2>${esc(s.room||s.title)}</h2><span class="desc">${d?`<button class="textlink" data-roomedit="${esc(s.room)}">Rename</button>`:""}</span>`}</div>
    <div class="rows">${s.questions.map(q=>{
      const changed=q.updated_by&&q.updated_by!==did&&!q.seen_by_designer;
      const editing=ui.editing[q.id];
      const open=!!ui.open[q.id]||editing;
      const text=dirText(q);
      return`<div class="qa ${open?"open":""} ${text?"":"blank"}" id="qa-${q.id}">
        <button class="qrow one" data-toggle="${q.id}" aria-expanded="${open}">
          <span class="qq ${text?"":"openq"}">${text?esc(text):`<span class="tag accent" style="margin-right:10px">Open</span>${esc(q.q)}`}</span>
          <span class="qs">${changed?`<span class="tag accent">${q.added_by&&q.added_by!==did?"New":"Changed"}</span>`:""}<span class="chev">${open?"−":"+"}</span></span>
        </button>
        ${open?`<div class="qbody">
          ${editing?`<form class="edit" data-qsave="${q.id}"><div class="field"><label>Directive</label><textarea class="input" id="ans-${q.id}">${esc(text)}</textarea></div>${d&&q.q?`<div class="field"><label>Notes from the meeting</label><textarea class="input small" id="notes-${q.id}">${esc(q.a||"")}</textarea></div>`:""}<div class="actions"><button class="btn tiny" type="submit">Save</button><button class="textlink" type="button" data-qcancel="${q.id}">Cancel</button>${d?`<button class="textlink" type="button" data-qdel="${q.id}">Delete</button>`:""}</div></form>`
          :`${text&&!(q.source_note_id&&project.notes.find(x=>x.id===q.source_note_id))?`<p class="a">${linkify(text)}</p>`:""}
            ${(()=>{const sn=q.source_note_id&&project.notes.find(x=>x.id===q.source_note_id);
              if(sn)return`<div class="src conv"><span class="label">The conversation</span><div class="mini"><div class="rtop"><b>${esc(nameOf(sn.author_id))}</b><span>${fmtStamp(sn.created_at)}</span></div><p class="rbody">${linkify(sn.body)}</p>${(sn.images||[]).length?`<div class="imgs">${sn.images.map(u=>`<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt=""></a>`).join("")}</div>`:""}</div>${(sn.replies||[]).map(r=>`<div class="mini"><div class="rtop"><b>${esc(nameOf(r.author_id))}</b><span>${fmtStamp(r.created_at)}</span></div><p class="rbody">${linkify(r.body)}</p></div>`).join("")}<div class="actions"><button class="textlink" data-conv="${esc(sn.room||"unsorted")}">Open in messages →</button></div></div>`;
              return (q.images||[]).length?`<div class="imgs">${q.images.map(u=>`<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt=""></a>`).join("")}</div>`:"";})()}
            ${q.source_session_id?(()=>{const x=(project.noteSessions||[]).find(r=>r.id===q.source_session_id);const src=(project.meetingNotes||[]).filter(n=>n.directive_id===q.id);return`<div class="src"><span class="label">From ${x?`the ${esc((SESSION_KIND[x.kind]||"notes").toLowerCase())}${x.title?` “${esc(x.title)}”`:""} on ${fmtLong(x.at)}`:"your notes"}</span>${src.map(n=>`<p class="small muted">${n.question?`<b>${esc(n.question)}</b> `:""}${linkify(n.body)}</p>`).join("")}</div>`;})():""}
            ${q.source_meeting_id?(()=>{const mt=(project.meetings||[]).find(x=>x.id===q.source_meeting_id);const src=(project.meetingNotes||[]).filter(n=>n.directive_id===q.id);return`<div class="src"><span class="label">From the meeting${mt?` on ${fmtLong(mt.when)}`:""}</span>${src.map(n=>`<p class="small muted">${n.question?`<b>${esc(n.question)}</b> `:""}${linkify(n.body)}</p>`).join("")}</div>`;})():""}
            ${q.q?`<div class="src"><span class="label">From the first meeting</span><p class="small">${esc(q.q)}</p>${q.a?`<p class="small muted">${esc(q.a)}</p>`:""}</div>`:""}
            ${(q.comments||[]).length?`<div class="replies">${q.comments.map(c=>`<div class="reply"><div class="rtop"><b>${esc(nameOf(c.author_id))}</b><span>${fmtStamp(c.created_at)}</span></div><p class="rbody">${linkify(c.body)}</p></div>`).join("")}</div>`:""}
            ${ui.commentOpen[q.id]?`<form class="ask" data-csave="${q.id}"><textarea class="input" id="cb-${q.id}" placeholder="${d?"A note back to them…":"A comment or a clarification…"}"></textarea><div class="actions"><button class="btn tiny" type="submit">Comment</button><button class="textlink" type="button" data-ccancel="${q.id}">Cancel</button></div></form>`:""}
            <div class="meta">${q.updated_at?`<span>${q.updated_by===did?"Recorded":"Updated"} by ${esc(nameOf(q.updated_by))} · ${fmtStamp(q.updated_at)}</span>`:""}${d||!q.q?`<button class="textlink" data-qedit="${q.id}">${text?"Edit":"Answer"}</button>`:""}${!ui.commentOpen[q.id]?`<button class="textlink" data-comment="${q.id}">Comment</button>`:""}${d&&changed?`<button class="textlink" data-qseen="${q.id}">Mark seen</button>`:""}</div>`}
        </div>`:""}
      </div>`;}).join("")}
      ${(()=>{const others=otherConvs(s);if(!others.length)return"";const key="other-"+s.id,open=!!ui.open[key];
        return`<div class="qa other ${open?"open":""}" id="qa-${key}"><button class="qrow one" data-toggle="${key}" aria-expanded="${open}"><span class="qq">Other conversations</span><span class="qs"><span class="chev">${open?"−":"+"}</span></span></button>
        ${open?`<div class="qbody">${others.map(n=>`<div class="mini"><div class="rtop"><b>${esc(nameOf(n.author_id))}</b><span>${fmtDate(n.created_at)}</span>${noteStatus(n)?`<span class="tag quiet">${STATUS[noteStatus(n)]}</span>`:""}</div><p class="rbody">${linkify(convSummary(n))}</p><div class="actions"><button class="textlink" data-conv="${esc(s.room)}" data-note="${n.id}">Open in messages →</button>${d?`<button class="textlink" data-conv="${esc(s.room)}" data-note="${n.id}" data-make="1">Make a directive</button>`:""}</div></div>`).join("")}</div>`:""}</div>`;})()}
      ${ui.editing["add-"+s.id]?`<form class="qa edit" data-dadd="${s.id}"><p class="label">New directive · ${esc(s.room||s.title)}</p><textarea class="input" id="dir-${s.id}" placeholder="${d?"Something to design to…":"Something you want the design to honor…"}"></textarea>${d?`<label class="small" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="tell-${s.id}"> Let the clients know</label>`:""}<div class="actions"><button class="btn tiny" type="submit">Add</button><button class="textlink" type="button" data-qcancel="add-${s.id}">Cancel</button></div></form>`:`<div class="qa"><div class="actions"><button class="btn ghost tiny" data-dnew="${s.id}">Add a directive</button></div></div>`}
    </div></section>`).join("")}
  ${d?(ui.roomAdd?roomAddForm():`<div class="actions"><button class="btn ghost" id="roomAddDir">Add a space</button></div>`):""}`;
}
function roomAddForm(){return`<form class="editbox" id="roomAddForm" style="max-width:420px"><div class="field"><label for="newRoom">New space</label><input class="input" id="newRoom" required placeholder="Garage"></div><div class="actions"><button class="btn tiny" type="submit">Add</button><button class="textlink" type="button" id="roomAddCancel">Cancel</button></div></form>`;}
function viewReview(){
  // Designer only: meeting notes on the left, the directive each becomes on the right. Edit, then accept.
  return`<div class="page-head"><p class="label">Design directives · meeting notes</p><h1>From notes to directives.</h1><p class="lede">Each question with the notes you took, and the directive it becomes. Edit any, then accept.</p>
  <div class="actions"><button class="btn tiny" id="acceptAll">Accept all</button><button class="textlink" id="reviewBack">Back to directives</button></div></div>
  ${project.intake.map(s=>`<section class="section"><div class="band"><h2>${esc(s.room||s.title)}</h2><span class="desc"></span></div>
    <div class="rev">${s.questions.filter(q=>q.q).map(q=>`<div class="revrow ${q.directive_reviewed?"ok":""}" id="rev-${q.id}">
      <div class="revl"><p class="small" style="color:var(--ink)">${esc(q.q)}</p><textarea class="input small" data-notes="${q.id}" placeholder="Notes from the meeting…">${esc(q.a||"")}</textarea></div>
      <div class="revr"><textarea class="input" data-dir="${q.id}" placeholder="The directive this becomes…">${esc(q.directive||"")}</textarea><div class="actions"><button class="btn tiny ${q.directive_reviewed?"ghost":""}" data-accept="${q.id}">${q.directive_reviewed?"Accepted":"Accept"}</button>${!q.directive&&q.a?`<button class="textlink" data-draft="${q.id}">Use notes as draft</button>`:""}</div></div>
    </div>`).join("")}
    <form class="revrow" data-qadd="${s.id}"><div class="revl"><input class="input" placeholder="A question to ask in the first meeting" required></div><div class="revr"><div class="actions"><button class="btn ghost tiny" type="submit">Add question</button></div></div></form></div></section>`).join("")}`;
}

function viewConversation(){
  const d=isDesigner(),did=(project.designer||{}).id;
  if(d&&newQReplies().length){for(const x of newQReplies()){ui.qNew[x.id]=true;x.seen_at=new Date().toISOString();}store.markQuestionRepliesSeen();setTimeout(renderNav,0);}
  if(!d){const pend=notifs.filter(n=>!n.seen_at&&(n.link||"")==="#conversation");if(pend.length){pend.forEach(n=>n.seen_at=new Date().toISOString());store.markNotifsSeenByLink("#conversation");setTimeout(renderNav,0);}}
  const rooms=["all","unsorted",...project.rooms];
  const count=r=>r==="all"?project.notes.length:r==="unsorted"?project.notes.filter(n=>!n.room).length:project.notes.filter(n=>n.room===r).length;
  const list=ui.sort==="recent"?project.notes.filter(n=>noteStatus(n)!=="integrated"):project.notes.filter(n=>ui.room==="all"||(ui.room==="unsorted"?!n.room:n.room===ui.room));
  const sel=(cur,id)=>`<select class="input" style="padding:7px 10px;width:auto;font-size:12px;letter-spacing:.08em;text-transform:uppercase" data-room="${id}" aria-label="Room"><option value="">Other</option>${project.rooms.map(r=>`<option ${r===cur?"selected":""}>${esc(r)}</option>`).join("")}</select>`;
  const secFor=room=>project.intake.find(s=>s.room===room);
  const unsorted=count("unsorted");
  const qf=q=>ui.sort==="recent"||ui.room==="all"||(ui.room==="unsorted"?!project.rooms.includes(q.room):q.room===ui.room);
  const items=[...list,...qBatches().map(b=>({qb:b,list:b.list.filter(qf),created_at:b.at})).filter(x=>x.list.length)].sort((x,y)=>new Date(y.created_at)-new Date(x.created_at));
  return`<div class="page-head"><p class="label">Messages</p><h1>Conversation</h1>${d?(unsorted?`<p class="lede">${unsorted} under Other — file ${unsorted>1?"them":"it"} by space when you can.</p>`:""):`<p class="lede">An idea, a photo, a question, a change of heart — I want to hear it, at any point. Post it here and it will be filed by room on its own. When it's a question, you'll see my answer underneath and get an email with it.</p>`}</div>
  <form class="compose" id="compose"><p class="label">New message</p>
    <textarea class="input" id="noteBody" placeholder="${d?"Something to show them, or an idea to float…":"We kept thinking about the table…"}"></textarea>
    <div class="files"><span class="btn ghost tiny filebtn">Add image<input type="file" id="noteFiles" accept="image/*" multiple></span>${ui.composeImgs.map(u=>`<img src="${u}" alt="">`).join("")}</div>
    <div class="actions"><button class="btn" type="submit">Post</button>${d&&(project.meetingNotes||[]).some(canSendQ)?`<a class="textlink" href="#questions">Send questions from my notes</a>`:""}</div></form>
  <section class="section"><div class="band"><div class="chips"><button class="chip ${ui.sort==="recent"?"on":""}" data-sort="recent">Open · recent</button><button class="chip ${ui.sort!=="recent"?"on":""}" data-sort="room">By room</button>${d&&unreadNotes().length?`<button class="textlink" id="readAllMsgs">Mark all read</button>`:""}</div><div class="rooms" ${ui.sort==="recent"?"hidden":""}>${rooms.map(r=>`<button class="chip ${ui.room===r?"on":""}" data-pick="${esc(r)}">${r==="all"?"All":r==="unsorted"?"Other":esc(r)}</button>`).join("")}${d?`<button class="textlink" id="roomAddMsg">Add a space</button>`:""}</div></div>
  ${d&&ui.roomAdd?roomAddForm():""}
  ${ui.sort!=="recent"&&ui.room!=="all"&&ui.room!=="unsorted"&&secFor(ui.room)?`<p class="small"><button class="textlink" data-dir="sec-${secFor(ui.room).id}">See the directives for ${esc(ui.room.toLowerCase())} →</button></p>`:""}
  <div class="note-list">${items.map(n=>{if(n.qb)return qBatchCard(n.qb,n.list);
    const mine=n.author_id===me.id,unread=!n.read_at&&n.author_id!==did,editing=ui.editing[n.id];
    const state=[];
    if(n.author_id!==did){state.push(n.read_at?`<span class="tag quiet">Read by ${esc(DESIGNER_NAME)} · ${fmtDate(n.read_at)}</span>`:`<span class="tag accent">${d?"Unread":"Not read yet"}</span>`);const st=noteStatus(n);if(st)state.push(`<span class="tag">${STATUS[st]}${n.status_at||n.integrated_at?` · ${fmtDate(n.status_at||n.integrated_at)}`:""}</span>`);}
    return`<article class="note ${unread?"unread":""}" id="note-${n.id}"><div class="top">${unread&&d?`<span class="dot"></span>`:""}<span class="by">${esc(nameOf(n.author_id))}</span><span class="when">${fmtStamp(n.created_at)}${n.edited_at?` · edited ${fmtStamp(n.edited_at)}`:""}</span>${sel(n.room,n.id)}</div>
      ${editing?`<form data-nsave="${n.id}" class="ask"><textarea class="input" id="nb-${n.id}">${esc(n.body)}</textarea><div class="actions"><button class="btn tiny" type="submit">Save</button><button class="textlink" type="button" data-ncancel="${n.id}">Cancel</button></div></form>`:`<p class="body">${linkify(n.body)}</p>`}
      ${n.images.length?`<div class="imgs">${n.images.map(u=>`<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt=""></a>`).join("")}</div>`:""}
      <div class="state">${state.join("")}</div>
      ${n.replies.length?`<div class="replies">${n.replies.map(r=>`<div class="reply"><div class="rtop"><b>${esc(nameOf(r.author_id))}</b><span>${fmtStamp(r.created_at)}</span></div><p class="rbody">${linkify(r.body)}</p></div>`).join("")}</div>`:""}
      ${ui.toDir[n.id]?`<form class="ask editbox" data-dirsave="${n.id}"><p class="label">Suggested directive</p><p class="small muted" id="tdhint-${n.id}">${n.summary&&!n.summary_stale?"A few sentences from the conversation. Edit before adding.":"Summarizing the conversation…"}</p><textarea class="input" id="td-${n.id}">${esc(n.summary&&!n.summary_stale?n.summary:suggestDirective(n))}</textarea><div class="row two"><div class="field"><label>Space</label><select class="input" id="tdroom-${n.id}">${project.intake.map(s=>`<option value="${s.id}" ${s.room===n.room?"selected":""}>${esc(s.room||s.title)}</option>`).join("")}</select></div></div><div class="actions"><button class="btn tiny" type="submit">Add directive</button><button class="textlink" type="button" data-tdcancel="${n.id}">Cancel</button></div></form>`:""}
      ${ui.replyOpen[n.id]?`<form class="ask" data-rsave="${n.id}"><textarea class="input" id="rb-${n.id}" placeholder="${d?"Yes — and here's what I'm thinking…":"Reply…"}"></textarea><div class="actions"><button class="btn tiny" type="submit">Reply</button><button class="textlink" type="button" data-rcancel="${n.id}">Cancel</button></div></form>`:""}
      <div class="actions">
        ${d&&n.author_id!==did?`<button class="btn ghost tiny" data-read="${n.id}" data-on="${n.read_at?"0":"1"}">${n.read_at?"Mark unread":"Mark read"}</button><span class="chips">${Object.entries(STATUS).map(([k,l])=>`<button class="chip ${noteStatus(n)===k?"on":""}" data-status="${k}" data-note="${n.id}">${l}</button>`).join("")}</span>`:""}
        ${!ui.replyOpen[n.id]?`<button class="textlink" data-reply="${n.id}">Reply</button>`:""}
        ${d&&!ui.toDir[n.id]?`<button class="textlink" data-todir="${n.id}">Make a directive</button>`:""}
        ${mine&&!editing?`<button class="textlink" data-nedit="${n.id}">Edit</button>`:""}
      </div></article>`;}).join("")||`<p class="muted" style="padding:28px 0">No notes here yet.</p>`}</div></section>`;
}

function viewTimeline(){
  const d=isDesigner();
  const payLabel={free:"Free",upcoming:"Not yet due",requested:"Requested",paid:"Paid"};
  const cs=currentStage();
  const phases=project.process||[];
  const activePhases=cs?(cs.focus||"").split("·").map(x=>x.trim().toLowerCase()):[];
  return`<div class="page-head"><p class="label">Timeline</p><h1>Where things stand.</h1></div>
  ${meetingBlock()}
  <section class="section"><div class="band"><h2>The process</h2><span class="desc"></span></div>
    <div class="phases">${phases.map((p,i)=>{const on=activePhases.includes(p.title.toLowerCase());return`<div class="phase ${on?"on":""}"><span class="label">${on?"Now":"&nbsp;"}</span><h3>${esc(p.title)}</h3><p class="small">${esc(p.body)}</p></div>`;}).join("")}</div></section>
  <section class="section"><div class="band"><h2>Meetings</h2><span class="desc"></span></div>
  <div class="stages">${project.stages.map(s=>{
    const p=s.payment||{};
    if(ui.stageEdit===s.id)return stageForm(s);
    return`<div class="stage ${s.status}"><span class="mark"></span><div style="display:grid;gap:14px;min-width:0">
      <div class="head"><h3>${esc(s.title)}</h3>${s.status==="current"?`<span class="tag accent">Now</span>`:s.status==="done"?`<span class="tag quiet">Done</span>`:""}${s.due?`<span class="small due">${s.status==="done"?"":"Expected "}${fmtLong(s.due)}</span>`:""}</div>
      ${s.focus?`<p class="label" style="color:var(--accent)">${esc(s.focus)}</p>`:""}
      <div class="grid"><div class="kv"><span class="label">What happens</span><span class="v">${esc(s.desc)}</span>${s.deliverable?`<span class="label" style="margin-top:8px">You receive</span><span class="v">${esc(s.deliverable)}</span>`:""}</div>
        <div class="kv"><span class="label">Fee</span><span class="fee">${s.standard!=null?`<s>${money(s.standard)}</s>`:""}${s.fee?money(s.fee)+(s.hourly?"/hr":""):"Free"}</span></div>
        <div class="kv"><span class="label">Payment</span>${!d&&p.status==="requested"?`<span class="pay ${p.status}"><span class="sq"></span>${payLabel[p.status]}${p.amount?` · ${money(p.amount)}`:""}</span><button class="textlink" data-pay="${s.id}" style="justify-self:start">Payment information</button>`:`<span class="pay ${p.status}"><span class="sq"></span>${payLabel[p.status]||p.status}${p.amount?` · ${money(p.amount)}`:""}${p.date?` · ${fmtDate(p.date)}`:""}</span>`}
        ${!d&&ui.payOpen===s.id?`<div class="payopts">
          ${cfg.PAY&&cfg.PAY.venmo?`<a class="payopt" href="https://venmo.com/u/${esc(cfg.PAY.venmo.replace(/^@/,""))}" target="_blank" rel="noopener"><span class="label">Venmo</span><span>@${esc(cfg.PAY.venmo.replace(/^@/,""))}</span></a>`:""}
          ${cfg.PAY&&cfg.PAY.zelle?`<div class="payopt"><span class="label">Zelle</span><span class="phone">${esc(cfg.PAY.zelle)}</span></div>`:""}
          <form class="payopt ask" data-payreq="${s.id}"><span class="label">Another way</span><textarea class="input small" placeholder="Check, bank transfer, something else — tell me what works." required></textarea><div class="actions"><button class="btn tiny" type="submit">Send request</button></div></form>
        </div>`:""}</div></div>
      ${d?`<div class="actions"><button class="textlink" data-sedit="${s.id}">Edit stage</button></div>`:""}</div></div>`;}).join("")}
  ${ui.stageEdit==="new"?stageForm({id:"new",order:project.stages.length+1,title:"",focus:"",desc:"",deliverable:"",due:null,status:"upcoming",standard:null,fee:null,hourly:false,payment:{status:"upcoming",amount:null,date:null}}):""}
  </div>${d&&ui.stageEdit!=="new"?`<div class="actions"><button class="btn ghost" id="addStage">Add a stage</button></div>`:""}</section>`;
}
function stageForm(s){
  const opt=(v,cur,l)=>`<option value="${v}" ${v===cur?"selected":""}>${l}</option>`;
  return`<form class="editbox" data-ssave="${s.id}"><p class="label">${s.id==="new"?"New stage":"Edit stage"}</p>
  <div class="row two"><div class="field"><label>Title</label><input class="input" name="title" value="${esc(s.title)}" required></div><div class="field"><label>Order</label><input class="input" name="order" type="number" value="${s.order}"></div></div>
  <div class="field"><label>Focus (phases, separated by ·)</label><input class="input" name="focus" value="${esc(s.focus||"")}" placeholder="Movement patterns · Feeling"></div>
  <div class="field"><label>What happens</label><textarea class="input" name="desc" style="min-height:70px">${esc(s.desc)}</textarea></div>
  <div class="field"><label>They receive</label><textarea class="input" name="deliverable" style="min-height:70px">${esc(s.deliverable)}</textarea></div>
  <div class="row three"><div class="field"><label>Status</label><select class="input" name="status">${opt("upcoming",s.status,"Upcoming")}${opt("current",s.status,"Now")}${opt("done",s.status,"Done")}</select></div><div class="field"><label>Expected date</label><input class="input" name="due" type="date" value="${toDateInput(s.due)}"></div><div class="field"><label>Hourly?</label><select class="input" name="hourly">${opt("0",s.hourly?"1":"0","No")}${opt("1",s.hourly?"1":"0","Yes")}</select></div></div>
  <div class="row three"><div class="field"><label>Standard fee</label><input class="input" name="standard" type="number" step="0.01" value="${s.standard==null?"":s.standard}"></div><div class="field"><label>Their fee</label><input class="input" name="fee" type="number" step="0.01" value="${s.fee==null?"":s.fee}"></div></div>
  <div class="row three"><div class="field"><label>Payment</label><select class="input" name="pstatus">${opt("free",s.payment.status,"Free")}${opt("upcoming",s.payment.status,"Not yet due")}${opt("requested",s.payment.status,"Requested")}${opt("paid",s.payment.status,"Paid")}</select></div><div class="field"><label>Amount</label><input class="input" name="pamount" type="number" step="0.01" value="${s.payment.amount==null?"":s.payment.amount}"></div><div class="field"><label>Date</label><input class="input" name="pdate" type="date" value="${toDateInput(s.payment.date)}"></div></div>
  <div class="actions"><button class="btn tiny" type="submit">Save</button><button class="textlink" type="button" data-scancel="1">Cancel</button>${s.id!=="new"?`<button class="textlink" type="button" data-sdel="${s.id}">Remove stage</button>`:""}</div></form>`;
}

/* ---------- meetings: propose, confirm or decline, with a short message history ---------- */
const MEET_KIND={propose:"Proposed",set:"Scheduled",confirm:"Confirmed",decline:"Can't make it",note:"Note"};
const meetThread=m=>(m&&Array.isArray(m.thread))?m.thread:[];
const meetStatus=m=>m?(m.status||"confirmed"):null;
/* Waiting on me: someone else proposed it and I haven't answered. */
const meetWaitingOnMe=m=>{if(!m||meetStatus(m)!=="proposed"||!m.proposed_by)return false;const byDesigner=m.proposed_by===(project.designer||{}).id;return isDesigner()?!byDesigner:byDesigner;};
const otherSide=()=>isDesigner()?(project.members.filter(x=>x.role!=="designer").map(x=>x.name.split(" ")[0]).join(" & ")||"the clients"):DESIGNER_NAME;
function calLink(m){
  const f=d=>new Date(d).toISOString().replace(/[-:]/g,"").replace(/\.\d{3}/,"");
  const end=new Date(new Date(m.when).getTime()+60*60*1000);
  return`https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(project.name+" · Parlā Studio")}&dates=${f(m.when)}/${f(end)}&location=${encodeURIComponent(m.where||"")}&details=${encodeURIComponent(m.notes||"")}`;
}
const meetPast=m=>!!m&&new Date(m.when).getTime()<Date.now()-3*3600e3;
/* An offered time is an exact time (ISO string) or a window {from,to,label}. */
const slotOf=o=>typeof o==="string"?{from:o,to:null,label:""}:{from:o.from,to:o.to||null,label:o.label||""};
const slotText=o=>{const x=slotOf(o);return`${fmtWeek(x.from)} · ${x.label||(x.to?`${fmtTime(x.from)} – ${fmtTime(x.to)}`:fmtTime(x.from))}`;};
const meetOpts=m=>(m&&Array.isArray(m.options)&&meetStatus(m)==="proposed"&&(m.options.length>1||(m.options.length===1&&slotOf(m.options[0]).to)))?m.options:[];
const SLOT_KIND=[["at","At"],["morning","Morning"],["afternoon","Afternoon"],["evening","Evening"],["any","Any time"],["between","Between"],["after","After"]];
const SLOT_PART={morning:["09:00","12:00","morning"],afternoon:["12:00","17:00","afternoon"],evening:["17:00","21:00","evening"],any:["09:00","21:00","any time"]};
function slotRow(o){
  const x=o?slotOf(o):null,loc=iso=>iso?toLocalInput(iso):"";
  const date=x?loc(x.from).slice(0,10):"",t1=x?loc(x.from).slice(11):"",t2=x&&x.to?loc(x.to).slice(11):"";
  const kind=!x||!x.to?"at":({"morning":"morning","afternoon":"afternoon","evening":"evening","any time":"any"})[x.label]||(/^after/.test(x.label)?"after":"between");
  return`<div class="slotrow" data-kind="${kind}"><input class="input tiny" type="date" name="sdate" value="${date}" aria-label="Day"><select class="input tiny" name="skind" aria-label="Kind of time">${SLOT_KIND.map(([k,l])=>`<option value="${k}" ${k===kind?"selected":""}>${l}</option>`).join("")}</select><input class="input tiny" type="time" name="st1" value="${t1}" aria-label="Time"><span class="sto small muted">and</span><input class="input tiny" type="time" name="st2" value="${t2}" aria-label="End time"><button class="textlink" type="button" data-slotdel="1">Remove</button></div>`;
}
/* Reads one form row. Returns null for an empty row, a string on a problem, or {slot}. */
function readSlot(r){
  const date=r.querySelector("[name=sdate]").value,kind=r.querySelector("[name=skind]").value,t1=r.querySelector("[name=st1]").value,t2=r.querySelector("[name=st2]").value;
  if(!date)return null;
  const at=t=>new Date(`${date}T${t}`).toISOString();
  if(SLOT_PART[kind]){const [a,b,label]=SLOT_PART[kind];return{slot:{from:at(a),to:at(b),label}};}
  if(!t1)return"Add a time for "+fmtDate(at("12:00"));
  if(kind==="at")return{slot:at(t1)};
  if(kind==="after"){const end=t1<"21:00"?"21:00":"23:59";return{slot:{from:at(t1),to:at(end),label:"after "+fmtTime(at(t1))}};}
  if(!t2||t2<=t1)return"Add an end time for "+fmtDate(at("12:00"));
  return{slot:{from:at(t1),to:at(t2),label:""}};
}
const fmtWhen=iso=>`${fmtWeek(iso)}, ${fmtTime(iso)}`;
function meetEntry(e,last){
  const k=e.kind==="propose"&&((e.options||[]).length>1||((e.options||[]).length===1&&typeof e.options[0]!=="string"))?"Offered times":(MEET_KIND[e.kind]||"Note");
  const hasOpts=e.kind==="propose"&&((e.options||[]).length>1||((e.options||[]).length===1&&slotOf(e.options[0]).to));
  const t=hasOpts?(last&&meetOpts(project.meeting).length?"":e.options.map(slotText).join(" · or ")):e.when&&(e.kind==="propose"||e.kind==="set"||e.kind==="confirm")?fmtWhen(e.when):"";
  return`<div class="mentry ${last?"last":""} k-${esc(e.kind)}"><div class="rtop"><b>${esc(nameOf(e.by))}</b><span>${k}${t?` · ${t}`:""}</span><span>${fmtStamp(e.at)}</span></div>${e.message?`<p class="rbody">${linkify(e.message)}</p>`:""}</div>`;
}
function meetingBlock(){
  const d=isDesigner(),m=project.meeting,st=meetStatus(m),th=meetThread(m);
  const past=meetPast(m),opts=meetOpts(m);
  const last=th[th.length-1],earlier=th.slice(0,-1);
  const waiting=!past&&meetWaitingOnMe(m);
  const mine=m&&st==="proposed"&&m.proposed_by===me.id;
  const decliner=st==="declined"?[...th].reverse().find(e=>e.kind==="decline"):null;
  const statusTag=!m||past?"":st==="confirmed"?`<span class="tag accent">Confirmed</span>`:st==="declined"?`<span class="tag">Can't make it</span>`:`<span class="tag">${opts.length?"Times offered":"Proposed"}</span>`;
  const statusLine=!m||past||st==="confirmed"?"":st==="declined"?`<span class="small muted">${decliner?esc(nameOf(decliner.by).split(" ")[0]):"Someone"} can't make ${opts.length?"these times":"this time"}.</span>`:mine?`<span class="small muted">Waiting for ${esc(otherSide())} to ${opts.length?"pick a time":"confirm"}.</span>`:`<span class="small muted">${esc(nameOf(m.proposed_by).split(" ")[0])} ${opts.length?"offered these times — pick one.":"proposed this time."}</span>`;
  const editing=ui.meetingEdit;
  const title=!m?"Next meeting":past?"Last meeting":st==="confirmed"?"Next meeting":"Meeting";
  const whenHtml=!m?`<p class="when-big">Nothing scheduled.</p>`:opts.length?`<div class="optlist">${opts.map(o=>`<p class="when-mid">${slotText(o)}</p>`).join("")}</div>`:`<p class="when-big">${fmtWeek(m.when)}<br>${fmtTime(m.when)}</p>`;
  return`<section class="section" id="meeting"><div class="band"><h2>${title}</h2><span class="desc"></span></div>
  <div class="meeting"><div style="display:grid;gap:18px">
    ${whenHtml}${m&&m.where?`<p class="label">${esc(m.where)}</p>`:""}
    ${m&&!past?`<div class="mstatus">${statusTag}${statusLine}${st==="confirmed"?`<a class="textlink" href="${calLink(m)}" target="_blank" rel="noopener">Add to calendar</a>`:""}</div>`:""}
    ${last?`<div class="mthread">
      ${ui.meetHist&&earlier.length?`<div class="mhist">${earlier.map(e=>meetEntry(e,false)).join("")}</div>`:""}
      <div class="mlastrow">${meetEntry(last,true)}${earlier.length?`<button class="chev" id="meetHist" aria-label="${ui.meetHist?"Hide history":"Show history"}" title="${ui.meetHist?"Hide history":"Show history"}">${ui.meetHist?"−":"+"}</button>`:""}</div>
    </div>`:(m&&m.notes?`<p style="max-width:52ch;color:var(--ink-2)">${linkify(m.notes)}</p>`:"")}
    ${waiting&&!editing?`<form class="editbox" id="meetRespond">${opts.length?`<div class="field"><label>Pick a time</label><div class="picks">${opts.map((o,i)=>{const x=slotOf(o);return`<div class="pickrow"><label class="pick"><input type="radio" name="pick" value="${i}" ${i?"":"checked"}> ${slotText(o)}</label>${x.to?`<span class="pickat small muted">Start at <input class="input tiny" type="time" data-pickt="${i}" value="${toLocalInput(x.from).slice(11)}" min="${toLocalInput(x.from).slice(11)}" max="${toLocalInput(x.to).slice(11)}"></span>`:""}</div>`;}).join("")}</div></div>`:""}<div class="field"><label>Note</label><textarea class="input small" name="message" placeholder="Optional — anything to add, or what would work instead"></textarea></div><div class="actions"><button class="btn tiny" type="submit" value="confirm">Confirm</button><button class="btn ghost tiny" type="submit" value="decline">${opts.length?"None of these work":"Can't make it"}</button></div></form>`:""}
    ${ui.meetReply&&!editing?`<form class="editbox" id="meetReplyForm"><div class="field"><label>Reply</label><textarea class="input small" name="message" required></textarea></div><div class="actions"><button class="btn tiny" type="submit">Send</button><button class="textlink" type="button" id="meetReplyCancel">Cancel</button></div></form>`:""}
    ${editing?`<form class="editbox" id="meetForm"><p class="label">${m&&!past?"Suggest another time":d?"Schedule a meeting":"Propose a meeting"}</p>
      <div class="field"><label>When</label><div class="slots" id="slotRows">${!m||past?slotRow(null):opts.length?opts.map(slotRow).join(""):slotRow(m.when)}</div><div class="actions"><button class="textlink" type="button" id="slotAdd">Add another time</button><span class="small muted">Each can be an exact time or a window. They pick one.</span></div></div>
      <div class="field"><label>Where</label><input class="input" name="where" value="${esc(m?m.where:"")}" placeholder="At the house, Zoom…"></div>
      <div class="field"><label>Note</label><textarea class="input small" name="notes" placeholder="${d?"What the meeting is for":"Anything to add"}"></textarea></div>
      ${d?`<label class="small checkrow"><input type="checkbox" name="agreed"> Already agreed — mark as confirmed</label>`:""}
      <div class="actions"><button class="btn tiny" type="submit">${d?"Send":"Propose"}</button><button class="textlink" type="button" id="meetCancel">Cancel</button></div></form>`:""}
    ${!editing&&!ui.meetReply?`<div class="actions">${m&&!past?`<button class="btn ghost tiny" id="meetEdit">Suggest another time</button>${last?`<button class="textlink" id="meetReply">Reply</button>`:""}`:`<button class="btn ghost tiny" id="meetEdit">${m?(d?"Schedule the next meeting":"Propose the next meeting"):(d?"Schedule a meeting":"Propose a meeting")}</button>`}${d?`<a class="textlink" href="#notes" data-ntabgo="prep">Prep</a><a class="textlink" href="#notes" data-ntabgo="meetings">Meeting notes</a>`:`<span class="small muted">Or text ${esc(DESIGNER_NAME)}: <span class="phone">${esc(cfg.DESIGNER_PHONE||"")}</span></span>`}</div>`:""}
  </div></div></section>`;
}
async function meetPost(kind,extra){
  const m0=(kind==="propose"||kind==="set")&&meetPast(project.meeting)?{}:(project.meeting||{});
  const entry={id:uid(),by:me.id,at:new Date().toISOString(),kind,message:(extra.message||"").trim()};
  const m={...m0,thread:[...meetThread(m0),entry],change_request:null};
  if(kind==="propose"||kind==="set"){
    const opts=[...extra.slots].sort((a,b)=>new Date(slotOf(a).from)-new Date(slotOf(b).from));
    const keep=opts.length>1||typeof opts[0]!=="string";
    m.when=slotOf(opts[0]).from;m.where=extra.where;m.notes=entry.message;m.options=keep?opts:[];
    entry.when=m.when;entry.where=extra.where;if(keep)entry.options=opts;
    m.status=kind==="set"?"confirmed":"proposed";m.proposed_by=me.id;}
  if(kind==="confirm"){m.status="confirmed";if(extra.when){m.when=extra.when;}entry.when=m.when;m.options=[];}
  if(kind==="decline")m.status="declined";
  try{await store.saveMeeting(m);if(LIVE){const fresh=await store.loadProject(project.id);project.meetings=fresh.meetings;project.meeting=fresh.meeting;}else{project.meeting=store.project.meeting;project.meetings=store.project.meetings;}ui.meetingEdit=false;ui.meetReply=false;render();
    toast(kind==="confirm"?"Confirmed":kind==="decline"?`Sent — ${otherSide()} will see it`:kind==="note"?"Sent":kind==="set"?"Meeting scheduled":`Sent — ${otherSide()} can ${m.options.length?"pick a time":"confirm"}`);}
  catch(err){toast("Couldn't save: "+err.message);}
}

/* ---------- meeting notes: type during the meeting, turn into directives after ---------- */
function draftsFallback(ids){return ids.map(id=>(project.meetingNotes||[]).find(n=>n.id===id)).filter(n=>n&&(n.body||"").trim()).map(n=>({room:n.room||"",directive:n.body.trim().replace(/^./,c=>c.toUpperCase()).replace(/([^.!?])$/,"$1."),note_ids:[n.id]}));}
function secForRoom(room){return project.intake.find(s=>s.room===room)||project.intake.find(s=>s.title===room)||project.intake[0];}
/* A notes "session" is a scheduled meeting, or a call/meeting started from the notes page. */
const SESSION_KIND={call:"Call",meeting:"Meeting",visit:"Site visit"};
function sessions(){
  const ms=(project.meetings||[]).map(m=>({key:"m:"+m.id,type:"meeting",id:m.id,at:m.when,label:"Meeting",title:""}));
  const ns=(project.noteSessions||[]).map(x=>({key:"s:"+x.id,type:"session",id:x.id,at:x.at,label:SESSION_KIND[x.kind]||"Notes",title:x.title||""}));
  return [...ms,...ns].sort((x,y)=>new Date(y.at)-new Date(x.at));
}
function notesMeeting(){
  const all=sessions();
  if(ui.notesMeeting){const f=all.find(x=>x.key===ui.notesMeeting);if(f)return f;}
  const soon=Date.now()+12*3600e3;
  return all.find(x=>new Date(x.at).getTime()<=soon)||all[all.length-1]||null;
}
const isPrep=n=>(n.kind==="prep"||n.kind==="agenda")&&!n.meeting_id&&!n.session_id;
function notesFor(se){return (project.meetingNotes||[]).filter(n=>!isPrep(n)&&(!se?(!n.meeting_id&&!n.session_id):se.type==="meeting"?n.meeting_id===se.id:n.session_id===se.id));}
const prepItems=()=>(project.meetingNotes||[]).filter(isPrep);
const nextMeeting=()=>[...(project.meetings||[])].filter(m=>new Date(m.when).getTime()>Date.now()-3*3600e3&&meetStatus(m)!=="declined").sort((a,b)=>new Date(a.when)-new Date(b.when))[0]||null;
function notesTabs(){const t=ui.notesTab;return`<div class="chips ntabs">${[["prep","Next meeting"],["meetings","Meetings & calls"]].map(([k,l])=>`<button class="chip ${t===k?"on":""}" data-ntab="${k}">${l}</button>`).join("")}<a class="textlink tabout" href="#studio">Studio notes →</a></div>`;}
function prepRow(n,rooms){
  const q=n.kind==="prep";
  if(ui.noteEdit===n.id)return`<form class="mnote editing" data-mnsave="${n.id}">${q?`<input class="input small" name="question" value="${esc(n.question||"")}"><input type="hidden" name="body" value="">`:`<input type="hidden" name="question" value=""><textarea class="input small" name="body">${esc(n.body)}</textarea>`}<div class="actions"><select class="input tiny" name="room">${rooms.map(r=>`<option value="${esc(r)}" ${(n.room||"")===r?"selected":""}>${r?esc(r):"General"}</option>`).join("")}</select><button class="btn tiny" type="submit">Save</button><button class="textlink" type="button" data-mncancel="1">Cancel</button><button class="textlink" type="button" data-mndel="${n.id}">Remove</button></div></form>`;
  return`<div class="mnote ${n.done?"done":""}">${q?"":`<input type="checkbox" class="pcheck" data-pdone="${n.id}" ${n.done?"checked":""} aria-label="Covered">`}<div class="mtext"><p>${linkify(q?n.question:n.body)}</p></div><span class="mmeta">${n.room&&rooms.includes(n.room)?`<span class="tag quiet">${esc(n.room)}</span>`:""}<button class="textlink" data-mnedit="${n.id}">Edit</button></span></div>`;
}
function viewPrep(){
  const rooms=["",...project.rooms];if(!rooms.includes(ui.noteRoom))ui.noteRoom="";
  const nm=nextMeeting(),items=prepItems(),qs=items.filter(n=>n.kind==="prep"),ag=items.filter(n=>n.kind==="agenda");
  return notesTabs()+`<div class="page-head"><p class="label">Notes · Next meeting</p><h1>${nm&&!meetOpts(nm).length?fmtWeek(nm.when):"Next meeting"}</h1><p class="lede">${nm&&meetOpts(nm).length?"Times offered, not confirmed yet.":nm?`${fmtTime(nm.when)}${nm.where?` · ${esc(nm.where)}`:""}${meetStatus(nm)==="proposed"?" · not confirmed yet":""}`:"Nothing scheduled yet. What you prepare here waits for the next meeting or call."}</p></div>
  <section class="section"><div class="band"><h2>Questions to ask</h2><span class="desc"></span></div>
    <div class="notetake"><div class="chips">${rooms.map(r=>`<button class="chip ${ui.noteRoom===r?"on":""}" data-nroom="${esc(r)}">${r?esc(r):"General"}</button>`).join("")}</div>
    <form id="prepQForm" class="noteadd"><div class="noteaddrow"><input class="input" id="prepQ" placeholder="A question — press Enter"><button class="btn tiny" type="submit">Add</button></div></form></div>
    ${qs.length?`<div class="mnotes">${qs.map(n=>prepRow(n,rooms)).join("")}</div>`:""}${qs.some(canSendQ)?`<div class="actions" style="margin-top:18px"><button class="btn tiny" id="qGo" data-ids="${qs.filter(canSendQ).map(n=>n.id).join(",")}">Choose questions to send</button></div>`:""}</section>
  <section class="section"><div class="band"><h2>To cover or bring</h2><span class="desc"></span></div>
    <form id="prepAForm" class="noteadd"><div class="noteaddrow"><input class="input" id="prepA" placeholder="Samples to bring, a decision to get, something to show — press Enter"><button class="btn tiny" type="submit">Add</button></div></form>
    ${ag.length?`<div class="mnotes">${ag.map(n=>prepRow(n,rooms)).join("")}</div>`:""}</section>
  ${items.length?`<section class="section"><p class="small muted">During the meeting these show at the top of Meetings & calls, with a box under each question for the answer.</p></section>`:""}`;
}
const sessionName=se=>se?`${se.title||se.label} · ${fmtWeek(se.at)}`:"Notes";
function noteRow(n,rooms){
  if(ui.noteEdit===n.id)return`<form class="mnote editing" data-mnsave="${n.id}"><input class="input small" name="question" value="${esc(n.question||"")}" placeholder="Question (optional)"><textarea class="input small" name="body" placeholder="Answer or note">${esc(n.body)}</textarea><div class="actions"><select class="input tiny" name="room">${rooms.map(r=>`<option value="${esc(r)}" ${(n.room||"")===r?"selected":""}>${r?esc(r):"No room"}</option>`).join("")}</select>${(()=>{const all=sessions();const cur=n.meeting_id?"m:"+n.meeting_id:n.session_id?"s:"+n.session_id:"";return all.length>1?`<select class="input tiny" name="moveto" aria-label="Date">${all.map(x=>`<option value="${x.key}" ${x.key===cur?"selected":""}>${esc(sessionName(x))}</option>`).join("")}</select>`:"";})()}<button class="btn tiny" type="submit">Save</button><button class="textlink" type="button" data-mncancel="1">Cancel</button><button class="textlink" type="button" data-mndel="${n.id}">Remove</button></div></form>`;
  const unanswered=n.question&&!n.body;
  return`<div class="mnote ${n.directive_id?"done":n.skipped?"skipped":""} ${unanswered?"open":""}"><div class="mtext">${n.question?`<p class="mq">${linkify(n.question)}</p>`:""}${unanswered?`<form class="mans" data-nans="${n.id}"><textarea class="input small" name="body" rows="1" placeholder="Their answer — Enter to save"></textarea></form>`:`<p>${linkify(n.body)}</p>`}</div><span class="mmeta">${sentQ(n.id)?`<a class="textlink" href="#conversation">${sentQ(n.id).replies.some(x=>x.author_id!==(project.designer||{}).id)?"See their reply":"Sent to clients"}</a>`:""}${n.directive_id?`<span class="tag accent">Directive</span>`:n.skipped?`<span class="tag quiet">Skipped</span>`:""}<select class="input tiny catsel ${n.room&&rooms.includes(n.room)?"":"none"}" data-nroomset="${n.id}" aria-label="Room">${rooms.map(r=>`<option value="${esc(r)}" ${(rooms.includes(n.room||"")?(n.room||""):"")===r?"selected":""}>${r?esc(r):"No room"}</option>`).join("")}</select><button class="textlink" data-mnedit="${n.id}">Edit</button></span></div>`;
}
function viewMeetingNotes(){
  if(ui.notesTab==="prep")return viewPrep();
  const se=notesMeeting(),all=sessions(),notes=notesFor(se);
  const prep=prepItems().filter(n=>!n.done);
  const pending=notes.filter(n=>!n.directive_id&&!n.skipped&&(n.body||"").trim());
  const rooms=["",...project.rooms];
  if(!rooms.includes(ui.noteRoom))ui.noteRoom="";
  const roomOf=n=>rooms.includes(n.room||"")?(n.room||""):"";
  const nowLocal=toLocalInput(new Date().toISOString());
  const head=notesTabs()+`<div class="page-head"><p class="label">Notes${se?` · ${esc(se.label)}`:""}</p><h1>${se?esc(se.title||fmtWeek(se.at)):"Notes"}</h1>${se&&se.title?`<p class="lede">${fmtWeek(se.at)}, ${fmtTime(se.at)}</p>`:""}
    <div class="actions">${all.length>1?`<select class="input" id="notesPick" aria-label="Choose notes">${all.map(x=>`<option value="${x.key}" ${se&&x.key===se.key?"selected":""}>${esc(sessionName(x))}</option>`).join("")}</select>`:""}${ui.newSession||ui.sessionEdit?"":`<button class="btn ghost tiny" id="newSession">New notes</button>${se&&se.type==="session"?`<button class="textlink" id="sessionEditBtn">Edit this date</button>`:""}`}</div>
    ${ui.sessionEdit&&se&&se.type==="session"?(()=>{const x=(project.noteSessions||[]).find(r=>r.id===se.id)||{};return`<form class="editbox" id="sessionEditForm" style="max-width:620px"><div class="row three"><div class="field"><label>Type</label><select class="input" name="kind">${Object.entries(SESSION_KIND).map(([k,l])=>`<option value="${k}" ${k===x.kind?"selected":""}>${l}</option>`).join("")}</select></div><div class="field"><label>When</label><input class="input" type="datetime-local" name="at" value="${toLocalInput(x.at)}" required></div><div class="field"><label>Title</label><input class="input" name="title" value="${esc(x.title||"")}"></div></div><div class="actions"><button class="btn tiny" type="submit">Save</button><button class="textlink" type="button" id="sessionEditCancel">Cancel</button>${ui.sessionDel?`<button class="btn ghost tiny" type="button" id="sessionDelYes">Yes, delete it${notes.length?" and its notes":""}</button><button class="textlink" type="button" id="sessionDelNo">Keep</button>`:`<button class="textlink" type="button" id="sessionDel">Delete</button>`}</div>${ui.sessionDel&&notes.length?`<p class="small muted">Notes that became directives stay as directives. To keep the notes, move them to another date first (Edit on each note).</p>`:""}</form>`;})():""}
    ${ui.newSession?`<form class="editbox" id="sessionForm" style="max-width:620px"><div class="row three"><div class="field"><label>Type</label><select class="input" name="kind">${Object.entries(SESSION_KIND).map(([k,l])=>`<option value="${k}">${l}</option>`).join("")}</select></div><div class="field"><label>When</label><input class="input" type="datetime-local" name="at" value="${nowLocal}"></div><div class="field"><label>Title</label><input class="input" name="title" placeholder="Optional, e.g. Kitchen questions"></div></div><div class="actions"><button class="btn tiny" type="submit">Start</button><button class="textlink" type="button" id="sessionCancel">Cancel</button></div></form>`:""}</div>`;
  if(ui.notesDrafting)return head+`<section class="section"><p class="lede">Drafting directives from your notes…</p></section>`;
  if(ui.notesDrafts){
    const secOpts=sel=>project.intake.map(x=>`<option value="${x.id}" ${x.id===sel?"selected":""}>${esc(x.room||x.title)}</option>`).join("");
    return head+`<section class="section"><div class="band"><h2>Draft directives</h2><span class="desc"></span></div>
      ${ui.notesDrafts.length?`<div class="drafts">${ui.notesDrafts.map((dr,i)=>{const sec=secForRoom(dr.room);const src=dr.note_ids.map(id=>notes.find(n=>n.id===id)).filter(Boolean);return`<form class="editbox draft" data-ndraft="${i}">
        <div class="row two"><div class="field"><label>Room</label><select class="input" name="sec">${secOpts(sec&&sec.id)}</select></div></div>
        <div class="field"><label>Directive</label><textarea class="input" name="text">${esc(dr.directive)}</textarea></div>
        ${src.length?`<div class="src"><span class="label">From your notes</span>${src.map(n=>`<p class="small muted">${n.question?`<b>${esc(n.question)}</b> `:""}${linkify(n.body)}</p>`).join("")}</div>`:""}
        <div class="actions"><button class="btn tiny" type="submit">Add directive</button><button class="textlink" type="button" data-nskip="${i}">Skip</button></div></form>`;}).join("")}</div>
      <div class="actions"><button class="btn" id="draftsAll">Add all</button><button class="textlink" id="draftsBack">Back to notes</button></div>`
      :`<p class="lede">All done.</p><div class="actions"><a class="btn" href="#directives">See design directives</a><button class="textlink" id="draftsBack">Back to notes</button></div>`}</section>`;
  }
  const groups=rooms.map(r=>({r,list:notes.filter(n=>roomOf(n)===r)})).filter(g=>g.list.length);
  const toSend=notes.filter(canSendQ);
  return head+(toSend.length?`<section class="section"><div class="actions"><button class="btn" id="qGo" data-ids="${toSend.map(n=>n.id).join(",")}">Choose questions to send</button><span class="small muted">${toSend.length} here without an answer. You choose which ones to send next.</span></div></section>`:"")+(prep.length?`<section class="section"><div class="band"><h2>Prepared</h2><span class="desc"></span></div><div class="mnotes">${prep.map(n=>n.kind==="prep"?`<div class="mnote open"><div class="mtext"><p class="mq">${linkify(n.question)}</p><form class="mans" data-pans="${n.id}"><textarea class="input small" name="body" rows="1" placeholder="Their answer — Enter to save"></textarea></form></div><span class="mmeta">${n.room&&rooms.includes(n.room)?`<span class="tag quiet">${esc(n.room)}</span>`:""}</span></div>`:`<div class="mnote"><input type="checkbox" class="pcheck" data-pdone="${n.id}" aria-label="Covered"><div class="mtext"><p>${linkify(n.body)}</p></div></div>`).join("")}</div></section>`:"")+`<section class="section notetake">
    <form id="noteAdd" class="noteadd">
      <input class="input" id="noteQ" placeholder="Question (optional)">
      <div class="noteaddrow"><textarea class="input" id="noteIn" rows="2" placeholder="Answer or note — press Enter"></textarea><button class="btn tiny" type="submit">Add</button></div>
    </form>
    <div class="chips"><span class="label chiplabel">Room</span>${rooms.map(r=>`<button class="chip ${ui.noteRoom===r?"on":""}" data-nroom="${esc(r)}">${r?esc(r):"None"}</button>`).join("")}</div>
  </section>
  ${notes.length?`<section class="section"><div class="band"><h2>Notes</h2><span class="desc"></span><div class="chips sortchips"><button class="chip ${ui.notesSort==="date"?"on":""}" data-nsort="date">By date</button><button class="chip ${ui.notesSort==="room"?"on":""}" data-nsort="room">By room</button></div></div>
    ${ui.notesSort==="room"?groups.map(g=>`<h3 class="grouph">${g.r?esc(g.r):"No room"}</h3><div class="mnotes">${g.list.map(n=>noteRow(n,rooms)).join("")}</div>`).join(""):`<div class="mnotes">${[...notes].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at)).map(n=>noteRow(n,rooms)).join("")}</div>`}</section>`:""}
  ${pending.length?`<section class="section"><div class="actions"><button class="btn" id="notesDraft">Turn into directives</button><span class="small muted">Drafts directives from your answers and notes, combining ones about the same thing. You edit each before it's added.</span></div></section>`:notes.some(n=>(n.body||"").trim())?`<section class="section"><p class="small muted">Every answered note here has been added as a directive or skipped.</p></section>`:""}`;
}
async function addDraft(i,form){
  const dr=ui.notesDrafts[i];const text=form.elements.text.value.trim();const sid=form.elements.sec.value;if(!text)return false;
  const se=notesMeeting();
  const q=await store.addDirective(sid,text,se?(se.type==="meeting"?{source_meeting_id:se.id}:{source_session_id:se.id}):{});
  if(LIVE)project.intake.find(x=>x.id===sid).questions.push(q);
  for(const id of dr.note_ids){await store.updateMeetingNote(id,{directive_id:q.id});const n=(project.meetingNotes||[]).find(x=>x.id===id);if(n)n.directive_id=q.id;}
  return true;
}
function viewSettings(){
  return`<div class="page-head"><h1>Settings</h1></div>
  <section class="section"><div class="band"><h2>Name</h2><span class="desc"></span></div>
    <form id="nameSet" class="row" style="max-width:460px"><div class="field"><label for="setName">Name</label><input class="input" id="setName" value="${esc(me.name)}" required></div><div class="actions"><button class="btn tiny" type="submit">Save name</button></div></form></section>
  <section class="section"><div class="band"><h2>Email</h2><span class="desc"></span></div>
    <form id="emailSet" class="row" style="max-width:460px"><div class="field"><label for="setEmail">Email</label><input class="input" id="setEmail" type="email" value="${esc(me.email||"")}" required></div><div class="actions"><button class="btn tiny" type="submit">Change email</button></div><p class="small muted" id="emailMsg">${LIVE?"A confirmation link goes to the new address.":""}</p></form></section>
  <section class="section"><div class="band"><h2>Email alerts</h2><span class="desc"></span></div>
    <div class="switchrow" style="border:0;padding:0"><span class="small muted">${isDesigner()?"Get an email when a client posts, changes a directive, adds a document or asks about a meeting.":`Get an email when ${esc(DESIGNER_NAME)} replies, adds a meeting, or documents.`}</span><div class="chips"><button class="chip ${me.email_alerts?"on":""}" data-alerts="1">On</button><button class="chip ${me.email_alerts?"":"on"}" data-alerts="0">Off</button></div></div></section>
  <section class="section"><div class="band"><h2>Sign out</h2><span class="desc"></span></div>
    <div class="actions"><button class="btn ghost" id="signoutBtn">Sign out of this device</button></div></section>`;
}
/* ---------- events ---------- */
function bind(app){
  app.querySelectorAll("[data-pick]").forEach(b=>b.onclick=()=>{ui.room=b.dataset.pick;render();});
  app.querySelectorAll("[data-roomedit]").forEach(b=>b.onclick=()=>{ui.roomEdit=b.dataset.roomedit;render();});
  const rcn=$("#roomCancel",app);if(rcn)rcn.onclick=()=>{ui.roomEdit=null;render();};
  app.querySelectorAll("[data-roomrename]").forEach(f=>f.onsubmit=async e=>{e.preventDefault();const old=f.dataset.roomrename,nw=f.querySelector("input").value.trim();if(!nw||nw===old){ui.roomEdit=null;render();return;}if(project.rooms.includes(nw)){toast("There's already a space called "+nw);return;}try{await store.renameRoom(old,nw);if(LIVE)project=await store.loadProject(project.id);ui.roomEdit=null;if(ui.room===old)ui.room=nw;render();toast("Renamed");}catch(err){toast("Couldn't rename: "+err.message);}});
  app.querySelectorAll("[data-roomdel]").forEach(b=>b.onclick=async()=>{const r=b.dataset.roomdel;try{await store.setRooms(project.rooms.filter(x=>x!==r));if(LIVE)project=await store.loadProject(project.id);ui.roomEdit=null;render();toast("Removed");}catch(err){toast("Couldn't remove: "+err.message);}});
  for(const id of ["roomAddDir","roomAddMsg"]){const b=$("#"+id,app);if(b)b.onclick=()=>{ui.roomAdd=true;render();const i=$("#newRoom",app);if(i)i.focus();};}
  const rac=$("#roomAddCancel",app);if(rac)rac.onclick=()=>{ui.roomAdd=false;render();};
  const raf=$("#roomAddForm",app);if(raf)raf.onsubmit=async e=>{e.preventDefault();const r=$("#newRoom",app).value.trim();if(!r)return;if(project.rooms.includes(r)){toast("Already there");return;}try{await store.setRooms([...project.rooms,r]);if(LIVE)project=await store.loadProject(project.id);ui.roomAdd=false;render();toast("Added "+r);}catch(err){toast("Couldn't add: "+err.message);}};
  const ns=$("#nameSet",app);if(ns)ns.onsubmit=async e=>{e.preventDefault();const n=$("#setName",app).value.trim();if(!n)return;await store.setMyName(n);me.name=n;const m=(project.members||[]).find(x=>x.id===me.id);if(m)m.name=n;render();toast("Name saved");};
  const es=$("#emailSet",app);if(es)es.onsubmit=async e=>{e.preventDefault();const em=$("#setEmail",app).value.trim().toLowerCase();if(!em||em===(me.email||"").toLowerCase())return;const r=await store.setMyEmail(em);$("#emailMsg",app).textContent=r.ok?(LIVE?`Check ${me.email} and ${em} for confirmation links.`:"Email changed."):`Couldn't change it: ${r.error}`;if(r.ok&&!LIVE){me.email=em;const m=(project.members||[]).find(x=>x.id===me.id);if(m)m.email=em;}};
  const so=$("#signoutBtn",app);if(so)so.onclick=async()=>{await store.signOut();if(LIVE){me=null;project=null;notifs=[];summaries=null;try{localStorage.removeItem("parla-studio-project");sessionStorage.removeItem("parla-studio-pin");}catch(e){}location.hash="";render();}else toast("Preview: sign-out does nothing here");};
  const cl=$("#copyLink",app);if(cl)cl.onclick=async()=>{const t=projectLink();try{await navigator.clipboard.writeText(t);toast("Link copied");}catch(e){const el=$("#projLink",app);el.hidden=false;const r=document.createRange();r.selectNodeContents(el);const sel=getSelection();sel.removeAllRanges();sel.addRange(r);toast("Select and copy the link");}};
  const pe=$("#projEdit",app);if(pe)pe.onclick=()=>{ui.projEdit=true;render();};
  const pc=$("#projCancel",app);if(pc)pc.onclick=()=>{ui.projEdit=false;render();};
  const pf=$("#projForm",app);if(pf)pf.onsubmit=async e=>{e.preventDefault();const name=$("#pjName",app).value.trim();const clients=$("#pjClients",app).value.split(/[\n,]/).map(x=>x.trim()).filter(Boolean).map(x=>{const m=x.match(/^(.*?)\s*<([^>]+)>$/);return m?{name:m[1].trim(),email:m[2].trim().toLowerCase()}:{name:"",email:x.toLowerCase()};});const rooms=[...new Set($("#pjRooms",app).value.split(/\n/).map(x=>x.trim()).filter(Boolean))];try{await store.updateProject(name,clients);await store.setRooms(rooms);if(LIVE)project=await store.loadProject(project.id);else{project.name=name;project.rooms=rooms;}ui.projEdit=false;summaries=null;render();toast("Project saved");}catch(err){toast("Couldn't save: "+err.message);}};
  app.querySelectorAll("[data-alerts]").forEach(b=>b.onclick=async()=>{const on=b.dataset.alerts==="1";if(on===!!me.email_alerts)return;me.email_alerts=on;await store.setEmailAlerts(on);render();toast(on?"Email alerts on":"Email alerts off");});

  app.querySelectorAll("[data-sort]").forEach(b=>b.onclick=()=>{ui.sort=b.dataset.sort;render();});
  const ram=$("#readAllMsgs",app);if(ram)ram.onclick=async()=>{for(const n of unreadNotes()){await store.markRead(n.id,true);n.read_at=new Date().toISOString();}render();toast("All read");};
  app.querySelectorAll("[data-toggle]").forEach(b=>b.onclick=()=>{const id=b.dataset.toggle;if(ui.editing[id])return;ui.open[id]=!ui.open[id];render();});
  const rb=$("#reviewBtn",app);if(rb)rb.onclick=()=>{ui.review=true;render();};
  const rk=$("#reviewBack",app);if(rk)rk.onclick=()=>{ui.review=false;render();};
  const acceptOne=async id=>{const f=app.querySelector(`#rev-${id}`);const dir=f.querySelector("[data-dir]").value.trim(),notes=f.querySelector("[data-notes]").value.trim();await store.saveDirective(id,{directive:dir,a:notes,directive_reviewed:true});project.intake.forEach(s=>s.questions.forEach(q=>{if(q.id===id){q.directive=dir;q.a=notes;q.directive_reviewed=true;}}));};
  app.querySelectorAll("[data-qadd]").forEach(f=>f.onsubmit=async e=>{e.preventDefault();const sid=f.dataset.qadd,text=f.querySelector("input").value.trim();if(!text)return;const q=await store.addQuestion(sid,text);if(LIVE)project.intake.find(x=>x.id===sid).questions.push(q);render();});
  app.querySelectorAll("[data-accept]").forEach(b=>b.onclick=async()=>{await acceptOne(b.dataset.accept);render();toast("Accepted");});
  app.querySelectorAll("[data-draft]").forEach(b=>b.onclick=()=>{const f=app.querySelector(`#rev-${b.dataset.draft}`);f.querySelector("[data-dir]").value=f.querySelector("[data-notes]").value;});
  const aa=$("#acceptAll",app);if(aa)aa.onclick=async()=>{for(const el of app.querySelectorAll(".revrow[id]"))if(el.querySelector("[data-dir]").value.trim())await acceptOne(el.id.slice(4));ui.review=false;render();toast("Directives updated");};
  app.querySelectorAll("[data-pay]").forEach(b=>b.onclick=()=>{ui.payOpen=ui.payOpen===b.dataset.pay?null:b.dataset.pay;render();});
  app.querySelectorAll("[data-payreq]").forEach(f=>f.onsubmit=async e=>{e.preventDefault();const st=project.stages.find(x=>x.id===f.dataset.payreq);const body=`Payment for ${st?st.title:"a stage"}: I'd like to pay another way. ${f.querySelector("textarea").value.trim()}`;try{const n=await store.addNote({room:"",body,images:[]});if(LIVE)project.notes.unshift(n);ui.payOpen=null;render();toast(`Sent — ${DESIGNER_NAME} will reply in messages`);}catch(err){toast("Couldn't send: "+err.message);}});
  app.querySelectorAll("[data-qedit]").forEach(b=>b.onclick=()=>{ui.editing[b.dataset.qedit]=true;ui.open[b.dataset.qedit]=true;render();$("#ans-"+b.dataset.qedit).focus();});
  app.querySelectorAll("[data-qcancel]").forEach(b=>b.onclick=()=>{delete ui.editing[b.dataset.qcancel];render();});
  app.querySelectorAll("[data-qseen]").forEach(b=>b.onclick=async()=>{await store.markAnswerSeen(b.dataset.qseen);project.intake.forEach(s=>s.questions.forEach(q=>{if(q.id===b.dataset.qseen)q.seen_by_designer=true;}));render();});
  app.querySelectorAll("[data-qsave]").forEach(f=>f.onsubmit=async e=>{e.preventDefault();const id=f.dataset.qsave,t=$("#ans-"+id).value.trim();const nEl=$("#notes-"+id);const patch={directive:t,updated_at:new Date().toISOString(),updated_by:me.id,seen_by_designer:isDesigner(),directive_reviewed:true};if(nEl)patch.a=nEl.value.trim();await store.saveDirective(id,patch);project.intake.forEach(s=>s.questions.forEach(q=>{if(q.id===id)Object.assign(q,patch);}));delete ui.editing[id];render();toast(isDesigner()?"Saved":`Saved — ${DESIGNER_NAME} will see this`);});
  app.querySelectorAll("[data-qdel]").forEach(b=>b.onclick=async()=>{const id=b.dataset.qdel;if(ui.confirmDel!==id){ui.confirmDel=id;b.textContent="Delete for sure?";return;}await store.deleteDirective(id);project.intake.forEach(s=>s.questions=s.questions.filter(q=>q.id!==id));delete ui.editing[id];ui.confirmDel=null;render();toast("Deleted");});
  app.querySelectorAll("[data-comment]").forEach(b=>b.onclick=()=>{ui.commentOpen[b.dataset.comment]=true;ui.open[b.dataset.comment]=true;render();$("#cb-"+b.dataset.comment).focus();});
  app.querySelectorAll("[data-ccancel]").forEach(b=>b.onclick=()=>{delete ui.commentOpen[b.dataset.ccancel];render();});
  app.querySelectorAll("[data-csave]").forEach(f=>f.onsubmit=async e=>{e.preventDefault();const id=f.dataset.csave,body=$("#cb-"+id).value.trim();if(!body)return;const c=await store.addComment(id,body);project.intake.forEach(s=>s.questions.forEach(q=>{if(q.id===id){q.comments=q.comments||[];if(!q.comments.some(x=>x.id===c.id))q.comments.push(c);if(!isDesigner())q.seen_by_designer=false;}}));delete ui.commentOpen[id];render();toast("Comment added");});
  const nf=$("#noteFiles",app);if(nf)nf.onchange=async()=>{for(const f of nf.files){try{ui.composeImgs.push(await store.uploadImage(f));}catch(err){toast("Upload failed: "+err.message);}}render();};
  const comp=$("#compose",app);if(comp)comp.onsubmit=async e=>{e.preventDefault();const body=$("#noteBody",app).value.trim();if(!body&&!ui.composeImgs.length)return;const room=autoRoom(body,project.rooms);try{const n=await store.addNote({room,body,images:ui.composeImgs});if(LIVE)project.notes.unshift(n);ui.composeImgs=[];ui.room="all";render();toast(room?"Posted · filed under "+room:"Posted · under Other for now");}catch(err){toast("Couldn't save: "+err.message);}};
  app.querySelectorAll("select[data-room]").forEach(s=>{s.onchange=async()=>{await store.setNoteRoom(s.dataset.room,s.value);const n=project.notes.find(x=>x.id===s.dataset.room);if(n)n.room=s.value;render();toast(s.value?"Moved to "+s.value:"Moved to Other");};});
  app.querySelectorAll("[data-jump]").forEach(b=>b.onclick=()=>{const el=document.getElementById(b.dataset.jump);if(el)el.scrollIntoView({block:"start",behavior:"smooth"});});
  app.querySelectorAll("[data-conv]").forEach(b=>b.onclick=()=>{ui.room=b.dataset.conv||"unsorted";ui.sort="room";if(b.dataset.note){ui.jumpNote=b.dataset.note;if(b.dataset.make)ui.toDir[b.dataset.note]=true;}if(location.hash==="#conversation")render();else location.hash="conversation";});
  app.querySelectorAll("[data-dir]").forEach(b=>b.onclick=()=>{ui.jump=b.dataset.dir;location.hash="directives";});
  app.querySelectorAll("[data-dnew]").forEach(b=>b.onclick=()=>{ui.editing["add-"+b.dataset.dnew]=true;render();$("#dir-"+b.dataset.dnew).focus();});
  app.querySelectorAll("[data-dadd]").forEach(f=>f.onsubmit=async e=>{e.preventDefault();const sid=f.dataset.dadd,t=$("#dir-"+sid).value.trim();if(!t)return;try{const q=await store.addDirective(sid,t);if(LIVE)project.intake.find(s=>s.id===sid).questions.push(q);const tell=$("#tell-"+sid);if(tell&&tell.checked)await store.tellClients(q.id);delete ui.editing["add-"+sid];ui.jump="sec-"+sid;render();toast(isDesigner()?(tell&&tell.checked?"Directive added · clients notified":"Directive added"):`Added — ${DESIGNER_NAME} will see it`);}catch(err){toast("Couldn't save: "+err.message);}});
  const df=$("#docFile",app);if(df)df.onchange=()=>{$("#docName",app).textContent=df.files[0]?df.files[0].name:"";};
  const docForm=$("#docForm",app);if(docForm)docForm.onsubmit=async e=>{e.preventDefault();let url=$("#docUrl",app).value.trim();const f=df&&df.files[0];try{if(f)url=await store.uploadImage(f);const doc={title:$("#docTitle",app).value.trim(),kind:$("#docKind",app).value.trim()||(f?f.name.split(".").pop().toUpperCase():"Link"),url,note:$("#docNote",app).value.trim(),created_at:new Date().toISOString()};await store.addDocument(doc);if(LIVE)project=await store.loadProject(project.id);render();toast("Added");}catch(err){toast("Couldn't add: "+err.message);}};
  app.querySelectorAll("[data-rmdoc]").forEach(b=>b.onclick=async e=>{e.preventDefault();e.stopPropagation();await store.removeDocument(b.dataset.rmdoc);project.documents=project.documents.filter(x=>x.id!==b.dataset.rmdoc);render();});
  app.querySelectorAll("[data-read]").forEach(b=>b.onclick=async()=>{const on=b.dataset.on==="1";await store.markRead(b.dataset.read,on);const n=project.notes.find(x=>x.id===b.dataset.read);n.read_at=on?new Date().toISOString():null;render();});
  app.querySelectorAll("[data-status]").forEach(b=>b.onclick=async()=>{const n=project.notes.find(x=>x.id===b.dataset.note);const st=noteStatus(n)===b.dataset.status?"":b.dataset.status;await store.setStatus(n.id,st);n.status=st;n.status_at=st?new Date().toISOString():null;n.integrated_at=st==="integrated"?n.status_at:null;if(st&&!n.read_at)n.read_at=n.status_at;render();toast(st?STATUS[st]:"Status cleared");});
  app.querySelectorAll("[data-todir]").forEach(b=>b.onclick=()=>{const id=b.dataset.todir;ui.toDir[id]=true;render();$("#td-"+id).focus();fillSummary(id);});
  app.querySelectorAll("[data-tdcancel]").forEach(b=>b.onclick=()=>{delete ui.toDir[b.dataset.tdcancel];render();});
  app.querySelectorAll("[data-dirsave]").forEach(f=>f.onsubmit=async e=>{e.preventDefault();const id=f.dataset.dirsave,text=$("#td-"+id).value.trim(),sid=$("#tdroom-"+id).value;if(!text)return;const n=project.notes.find(x=>x.id===id);try{const q=await store.addDirective(sid,text,{images:n?n.images:[],source_note_id:id});if(LIVE)project.intake.find(x=>x.id===sid).questions.push(q);if(n){await store.setStatus(id,"directive");n.status="directive";n.status_at=new Date().toISOString();n.integrated_at=null;if(!n.read_at)n.read_at=n.status_at;}delete ui.toDir[id];render();toast("Added as a directive");}catch(err){toast("Couldn't add: "+err.message);}});
  app.querySelectorAll("[data-reply]").forEach(b=>b.onclick=()=>{ui.replyOpen[b.dataset.reply]=true;render();$("#rb-"+b.dataset.reply).focus();});
  app.querySelectorAll("[data-rcancel]").forEach(b=>b.onclick=()=>{delete ui.replyOpen[b.dataset.rcancel];render();});
  app.querySelectorAll("[data-rsave]").forEach(f=>f.onsubmit=async e=>{e.preventDefault();const id=f.dataset.rsave,body=$("#rb-"+id).value.trim();if(!body)return;const r=await store.addReply(id,body);if(LIVE)project.notes.find(x=>x.id===id).replies.push(r);if(isDesigner()){const n=project.notes.find(x=>x.id===id);if(!n.read_at){await store.markRead(id,true);n.read_at=new Date().toISOString();}}delete ui.replyOpen[id];render();toast("Reply posted");});
  app.querySelectorAll("[data-nedit]").forEach(b=>b.onclick=()=>{ui.editing[b.dataset.nedit]=true;render();$("#nb-"+b.dataset.nedit).focus();});
  app.querySelectorAll("[data-ncancel]").forEach(b=>b.onclick=()=>{delete ui.editing[b.dataset.ncancel];render();});
  app.querySelectorAll("[data-nsave]").forEach(f=>f.onsubmit=async e=>{e.preventDefault();const id=f.dataset.nsave,body=$("#nb-"+id).value.trim();await store.editNote(id,body);const n=project.notes.find(x=>x.id===id);n.body=body;n.edited_at=new Date().toISOString();if(!isDesigner())n.read_at=null;delete ui.editing[id];render();toast("Edited");});
  app.querySelectorAll("[data-sedit]").forEach(b=>b.onclick=()=>{ui.stageEdit=b.dataset.sedit;render();});
  const add=$("#addStage",app);if(add)add.onclick=()=>{ui.stageEdit="new";render();};
  app.querySelectorAll("[data-scancel]").forEach(b=>b.onclick=()=>{ui.stageEdit=null;render();});
  app.querySelectorAll("[data-sdel]").forEach(b=>b.onclick=async()=>{await store.deleteStage(b.dataset.sdel);project.stages=project.stages.filter(s=>s.id!==b.dataset.sdel);ui.stageEdit=null;render();toast("Stage removed");});
  app.querySelectorAll("[data-ssave]").forEach(f=>f.onsubmit=async e=>{e.preventDefault();const v=n=>f.elements[n].value;const num=n=>v(n)===""?null:Number(v(n));
    const st={id:f.dataset.ssave,order:Number(v("order"))||project.stages.length+1,title:v("title").trim(),focus:v("focus").trim(),desc:v("desc").trim(),deliverable:v("deliverable").trim(),due:v("due")?new Date(v("due")+"T12:00").toISOString():null,status:v("status"),standard:num("standard"),fee:num("fee"),hourly:v("hourly")==="1",payment:{status:v("pstatus"),amount:num("pamount"),date:v("pdate")?new Date(v("pdate")+"T12:00").toISOString():null}};
    if(st.status==="current")project.stages.forEach(s=>{if(s.id!==st.id&&s.status==="current"){s.status="done";store.saveStage(s);}});
    try{await store.saveStage(st);if(LIVE)project=await store.loadProject(project.id);ui.stageEdit=null;render();toast("Timeline updated");}catch(err){toast("Couldn't save: "+err.message);}});
  const me1=$("#meetEdit",app);if(me1)me1.onclick=()=>{ui.meetingEdit=true;ui.meetReply=false;render();};
  const mc=$("#meetCancel",app);if(mc)mc.onclick=()=>{ui.meetingEdit=false;render();};
  const mh=$("#meetHist",app);if(mh)mh.onclick=()=>{ui.meetHist=!ui.meetHist;render();};
  const mr=$("#meetReply",app);if(mr)mr.onclick=()=>{ui.meetReply=true;render();const t=$("#meetReplyForm textarea");if(t)t.focus();};
  const mrc=$("#meetReplyCancel",app);if(mrc)mrc.onclick=()=>{ui.meetReply=false;render();};
  const mrf=$("#meetReplyForm",app);if(mrf)mrf.onsubmit=e=>{e.preventDefault();meetPost("note",{message:mrf.elements.message.value});};
  const mrs=$("#meetRespond",app);if(mrs)mrs.onsubmit=e=>{e.preventDefault();const act=(e.submitter&&e.submitter.value)||"confirm";const pk=mrs.querySelector("input[name=pick]:checked");let when=null;
    if(act==="confirm"&&pk){const x=slotOf(meetOpts(project.meeting)[+pk.value]);if(x.to){const tv=mrs.querySelector(`[data-pickt="${pk.value}"]`).value;if(!tv){toast("Choose a start time");return;}const w=new Date(`${toLocalInput(x.from).slice(0,10)}T${tv}`);if(w<new Date(x.from)||w>new Date(x.to)){toast("Pick a time inside that window");return;}when=w.toISOString();}else when=x.from;}
    meetPost(act,{message:mrs.elements.message.value,when});};
  const srw=$("#slotRows",app);if(srw){const wire=()=>srw.querySelectorAll(".slotrow").forEach(r=>{r.querySelector("[name=skind]").onchange=e=>{r.dataset.kind=e.target.value;};r.querySelector("[data-slotdel]").onclick=()=>{if(srw.children.length>1)r.remove();};});wire();$("#slotAdd",app).onclick=()=>{srw.insertAdjacentHTML("beforeend",slotRow(null));wire();const d=srw.lastElementChild.querySelector("[name=sdate]");if(d)d.focus();};}
  const mf=$("#meetForm",app);if(mf)mf.onsubmit=e=>{e.preventDefault();const agreed=mf.elements.agreed&&mf.elements.agreed.checked;const slots=[];
    for(const r of mf.querySelectorAll(".slotrow")){const v=readSlot(r);if(typeof v==="string"){toast(v);return;}if(v)slots.push(v.slot);}
    if(!slots.length){toast("Add a day");return;}
    if(agreed&&(slots.length>1||typeof slots[0]!=="string")){toast("To mark it confirmed, give one exact time");return;}
    meetPost(agreed?"set":"propose",{slots,where:mf.elements.where.value.trim(),message:mf.elements.notes.value});};
  // questions
  const qgo=$("#qGo",app);if(qgo)qgo.onclick=()=>{ui.qSel={};qgo.dataset.ids.split(",").forEach(id=>ui.qSel[id]=true);location.hash="questions";};
  app.querySelectorAll("[data-qsel]").forEach(c=>c.onchange=()=>{ui.qSel[c.dataset.qsel]=c.checked;ui.qAsk=false;render();const el=$("#qs-"+c.dataset.qsel);if(el)el.focus();});
  const qall=$("#qAll",app);if(qall)qall.onclick=()=>{const r=project.meetingNotes.filter(canSendQ),all=r.every(n=>ui.qSel[n.id]);ui.qSel={};if(!all)r.forEach(n=>ui.qSel[n.id]=true);ui.qAsk=false;render();};
  const qask=$("#qAsk",app);if(qask)qask.onclick=()=>{ui.qAsk=true;render();$("#qSend").focus();};
  const qno=$("#qAskNo",app);if(qno)qno.onclick=()=>{ui.qAsk=false;render();};
  const qsend=$("#qSend",app);if(qsend)qsend.onclick=async()=>{qsend.disabled=true;const ids=project.meetingNotes.filter(n=>canSendQ(n)&&ui.qSel[n.id]).map(n=>n.id);try{const n=await store.sendQuestions(ids);project.questions=await store.loadQuestions(project.id);ui.qSel={};ui.qAsk=false;ui.sort="recent";toast(`Sent ${n} question${n===1?"":"s"} as a message`);location.hash="conversation";}catch(err){qsend.disabled=false;toast("Couldn't send: "+err.message);}};
  app.querySelectorAll("[data-qback]").forEach(b=>b.onclick=()=>{ui.qBack=b.dataset.qback;render();});
  app.querySelectorAll("[data-qbackno]").forEach(b=>b.onclick=()=>{ui.qBack=null;render();});
  app.querySelectorAll("[data-qbackyes]").forEach(b=>b.onclick=async()=>{const id=b.dataset.qbackyes;try{const fresh=await store.loadQuestions(project.id);const q=fresh.find(x=>x.id===id);project.questions=fresh;ui.qBack=null;if(q&&q.replies.length){render();toast("They just answered it, so it stays");return;}await store.takeBackQuestion(id);project.questions=fresh.filter(x=>x.id!==id);render();toast("Taken back");}catch(err){toast("Couldn't take it back: "+err.message);}});
  app.querySelectorAll("[data-qmore]").forEach(b=>b.onclick=()=>{const id=b.dataset.qmore;ui.qOpen[id]=true;render();const t=$(`[data-qdraft="${id}"]`);if(t)t.focus();});
  app.querySelectorAll("[data-qdraft]").forEach(t=>t.oninput=()=>{ui.qDraft[t.dataset.qdraft]=t.value;});
  const postReply=async(id,x)=>{const r=await store.addQuestionReply(id,x);const q=sentQs().find(y=>y.id===id);if(q&&!q.replies.some(y=>y.id===r.id))q.replies.push(r);delete ui.qOpen[id];};
  app.querySelectorAll("[data-qreply]").forEach(f=>f.onsubmit=async e=>{e.preventDefault();const id=f.dataset.qreply,body=(ui.qDraft[id]||"").trim();if(!body)return;const b=f.querySelector("[type=submit]");b.disabled=true;try{await postReply(id,{body});delete ui.qDraft[id];render();toast(isDesigner()?"Reply sent":`Sent to ${DESIGNER_NAME}`);}catch(err){b.disabled=false;toast("Couldn't send: "+err.message);}});
  app.querySelectorAll("[data-vstart]").forEach(b=>b.onclick=()=>voiceStart(b.dataset.vstart));
  app.querySelectorAll("[data-vfile]").forEach(i=>i.onchange=()=>voiceFromFile(i.dataset.vfile,i.files[0]));
  app.querySelectorAll("[data-vstop]").forEach(b=>b.onclick=voiceStop);
  app.querySelectorAll("[data-vcancel]").forEach(b=>b.onclick=()=>{const r=voice&&voice.rec;voiceClear();if(r&&r.state!=="inactive")r.stop();render();});
  app.querySelectorAll("[data-vagain]").forEach(b=>b.onclick=()=>{voiceClear();voiceStart(b.dataset.vagain);});
  app.querySelectorAll("[data-vsend]").forEach(b=>b.onclick=async()=>{const v=voice;if(!v||v.state==="saving")return;v.state="saving";render();try{await postReply(b.dataset.vsend,{blob:v.blob,secs:v.secs,mime:v.mime});voiceClear();render();toast(isDesigner()?"Voice memo sent":`Voice memo sent to ${DESIGNER_NAME}`);}catch(err){v.state="done";render();toast("Couldn't send, your memo is still here: "+err.message);}});
  const saveQNote=async(n,body)=>{const patch=answerPatch(n,body);await store.updateMeetingNote(n.id,patch);Object.assign(n,patch);render();toast("Saved to your notes");};
  app.querySelectorAll("[data-quse]").forEach(b=>b.onclick=async()=>{const q=sentQs().find(x=>x.id===b.dataset.q),x=q.replies.find(y=>y.id===b.dataset.quse),n=project.meetingNotes.find(y=>y.id===q.note_id);try{await saveQNote(n,[(n.body||"").trim(),x.body].filter(Boolean).join("\n"));}catch(err){toast("Couldn't save: "+err.message);}});
  app.querySelectorAll("[data-qans]").forEach(f=>{const t=f.elements.body;const go=async()=>{const body=t.value.trim();if(!body)return;try{await saveQNote(project.meetingNotes.find(x=>x.id===f.dataset.qans),body);}catch(err){toast("Couldn't save: "+err.message);}};f.onsubmit=e=>{e.preventDefault();go();};t.onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();go();}};});
  // meeting notes
  app.querySelectorAll("[data-nroom]").forEach(b=>b.onclick=()=>{ui.noteRoom=b.dataset.nroom;ui.focusNote=true;render();});
  const np=$("#notesPick",app);if(np)np.onchange=()=>{ui.notesMeeting=np.value;ui.notesDrafts=null;ui.sessionEdit=false;ui.sessionDel=false;render();};
  const na=$("#noteAdd",app);if(na){const ta=$("#noteIn",app),qi=$("#noteQ",app);
    const add=async()=>{const body=ta.value.trim(),question=qi.value.trim();if(!body&&!question)return;ta.value="";qi.value="";const se=notesMeeting();
      try{const n=await store.addMeetingNote({meeting_id:se&&se.type==="meeting"?se.id:null,session_id:se&&se.type==="session"?se.id:null,room:ui.noteRoom,question,body});if(LIVE){project.meetingNotes=project.meetingNotes||[];project.meetingNotes.push(n);}ui.focusNote=question&&!body?"q":true;render();}
      catch(err){ta.value=body;qi.value=question;toast("Couldn't save: "+err.message);}};
    na.onsubmit=e=>{e.preventDefault();add();};
    ta.onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();add();}};
    qi.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();if(e.metaKey||e.ctrlKey||e.altKey)add();else ta.focus();}};}
  app.querySelectorAll("[data-nans]").forEach(f=>{const t=f.elements.body;const save=async()=>{const body=t.value.trim();if(!body)return;const id=f.dataset.nans;try{await store.updateMeetingNote(id,{body});const n=project.meetingNotes.find(x=>x.id===id);if(n)n.body=body;render();}catch(err){toast("Couldn't save: "+err.message);}};
    f.onsubmit=e=>{e.preventDefault();save();};t.onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();save();}};});
  app.querySelectorAll("[data-ntab]").forEach(b=>b.onclick=()=>{ui.notesTab=b.dataset.ntab;ui.noteEdit=null;ui.notesDrafts=null;render();});
  app.querySelectorAll("[data-ntabgo]").forEach(b=>b.onclick=()=>{ui.notesTab=b.dataset.ntabgo;});
  const addPrep=async(kind,input)=>{const v=input.value.trim();if(!v)return;input.value="";try{const n=await store.addMeetingNote({kind,room:kind==="prep"?ui.noteRoom:"",question:kind==="prep"?v:"",body:kind==="agenda"?v:""});if(LIVE){project.meetingNotes=project.meetingNotes||[];project.meetingNotes.push(n);}ui.focusNote=kind==="prep"?"pq":"pa";render();}catch(err){input.value=v;toast("Couldn't save: "+err.message);}};
  const pqf=$("#prepQForm",app);if(pqf)pqf.onsubmit=e=>{e.preventDefault();addPrep("prep",$("#prepQ",app));};
  const paf=$("#prepAForm",app);if(paf)paf.onsubmit=e=>{e.preventDefault();addPrep("agenda",$("#prepA",app));};
  app.querySelectorAll("[data-pdone]").forEach(c=>c.onchange=async()=>{const id=c.dataset.pdone;try{await store.updateMeetingNote(id,{done:c.checked});const n=project.meetingNotes.find(x=>x.id===id);if(n)n.done=c.checked;render();}catch(err){toast("Couldn't save: "+err.message);}});
  app.querySelectorAll("[data-pans]").forEach(f=>{const t=f.elements.body;const save=async()=>{const body=t.value.trim();if(!body)return;const id=f.dataset.pans;const se=notesMeeting();const patch={body,kind:"note",meeting_id:se&&se.type==="meeting"?se.id:null,session_id:se&&se.type==="session"?se.id:null};try{await store.updateMeetingNote(id,patch);const n=project.meetingNotes.find(x=>x.id===id);if(n)Object.assign(n,patch);render();}catch(err){toast("Couldn't save: "+err.message);}};
    f.onsubmit=e=>{e.preventDefault();save();};t.onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();save();}};});
  app.querySelectorAll("[data-nsort]").forEach(b=>b.onclick=()=>{ui.notesSort=b.dataset.nsort;render();});
  app.querySelectorAll("[data-nroomset]").forEach(sel=>sel.onchange=async()=>{const id=sel.dataset.nroomset;try{await store.updateMeetingNote(id,{room:sel.value});const n=project.meetingNotes.find(x=>x.id===id);if(n)n.room=sel.value;render();}catch(err){toast("Couldn't save: "+err.message);}});
  const seb=$("#sessionEditBtn",app);if(seb)seb.onclick=()=>{ui.sessionEdit=true;ui.sessionDel=false;render();};
  const sec=$("#sessionEditCancel",app);if(sec)sec.onclick=()=>{ui.sessionEdit=false;ui.sessionDel=false;render();};
  const sdl=$("#sessionDel",app);if(sdl)sdl.onclick=()=>{ui.sessionDel=true;render();};
  const sdn=$("#sessionDelNo",app);if(sdn)sdn.onclick=()=>{ui.sessionDel=false;render();};
  const sef=$("#sessionEditForm",app);if(sef)sef.onsubmit=async e=>{e.preventDefault();const se=notesMeeting();const patch={kind:sef.elements.kind.value,title:sef.elements.title.value.trim(),at:new Date(sef.elements.at.value).toISOString()};try{await store.updateSession(se.id,patch);const x=project.noteSessions.find(r=>r.id===se.id);if(x)Object.assign(x,patch);ui.sessionEdit=false;render();toast("Saved");}catch(err){toast("Couldn't save: "+err.message);}};
  const sdy=$("#sessionDelYes",app);if(sdy)sdy.onclick=async()=>{const se=notesMeeting();try{await store.deleteSession(se.id);project.noteSessions=(project.noteSessions||[]).filter(r=>r.id!==se.id);project.meetingNotes=(project.meetingNotes||[]).filter(n=>n.session_id!==se.id);ui.sessionEdit=false;ui.sessionDel=false;ui.notesMeeting=null;render();toast("Deleted");}catch(err){toast("Couldn't delete: "+err.message);}};
  const nsb=$("#newSession",app);if(nsb)nsb.onclick=()=>{ui.newSession=true;render();};
  const nsc=$("#sessionCancel",app);if(nsc)nsc.onclick=()=>{ui.newSession=false;render();};
  const sf=$("#sessionForm",app);if(sf)sf.onsubmit=async e=>{e.preventDefault();const at=sf.elements.at.value?new Date(sf.elements.at.value).toISOString():new Date().toISOString();try{const x=await store.addSession({kind:sf.elements.kind.value,title:sf.elements.title.value.trim(),at});if(LIVE){project.noteSessions=project.noteSessions||[];project.noteSessions.unshift(x);}ui.notesMeeting="s:"+x.id;ui.newSession=false;ui.notesDrafts=null;ui.focusNote="q";render();}catch(err){toast("Couldn't start: "+err.message);}};
  app.querySelectorAll("[data-mnedit]").forEach(b=>b.onclick=()=>{ui.noteEdit=b.dataset.mnedit;render();});
  app.querySelectorAll("[data-mncancel]").forEach(b=>b.onclick=()=>{ui.noteEdit=null;render();});
  app.querySelectorAll("[data-mnsave]").forEach(f=>f.onsubmit=async e=>{e.preventDefault();const id=f.dataset.mnsave;const patch={body:f.elements.body.value.trim(),question:f.elements.question.value.trim(),room:f.elements.room.value};if(!patch.body&&!patch.question)return;const mv=f.elements.moveto&&f.elements.moveto.value;if(mv){patch.meeting_id=mv.startsWith("m:")?mv.slice(2):null;patch.session_id=mv.startsWith("s:")?mv.slice(2):null;}try{await store.updateMeetingNote(id,patch);const n=project.meetingNotes.find(x=>x.id===id);if(n)Object.assign(n,patch);ui.noteEdit=null;render();}catch(err){toast("Couldn't save: "+err.message);}});
  app.querySelectorAll("[data-mndel]").forEach(b=>b.onclick=async()=>{const id=b.dataset.mndel;try{await store.deleteMeetingNote(id);project.meetingNotes=project.meetingNotes.filter(x=>x.id!==id);ui.noteEdit=null;render();}catch(err){toast("Couldn't remove: "+err.message);}});
  const nd=$("#notesDraft",app);if(nd)nd.onclick=async()=>{const ids=notesFor(notesMeeting()).filter(n=>!n.directive_id&&!n.skipped&&(n.body||"").trim()).map(n=>n.id);ui.notesDrafting=true;render();try{ui.notesDrafts=await store.draftFromNotes(ids);}finally{ui.notesDrafting=false;render();}};
  const db=$("#draftsBack",app);if(db)db.onclick=()=>{ui.notesDrafts=null;render();};
  app.querySelectorAll("[data-ndraft]").forEach(f=>f.onsubmit=async e=>{e.preventDefault();const i=+f.dataset.ndraft;try{if(await addDraft(i,f)){ui.notesDrafts.splice(i,1);render();toast("Directive added");}}catch(err){toast("Couldn't add: "+err.message);}});
  app.querySelectorAll("[data-nskip]").forEach(b=>b.onclick=async()=>{const i=+b.dataset.nskip;const dr=ui.notesDrafts[i];for(const id of dr.note_ids){await store.updateMeetingNote(id,{skipped:true});const n=project.meetingNotes.find(x=>x.id===id);if(n)n.skipped=true;}ui.notesDrafts.splice(i,1);render();});
  const da=$("#draftsAll",app);if(da)da.onclick=async()=>{const forms=[...app.querySelectorAll("[data-ndraft]")];let added=0;for(let i=forms.length-1;i>=0;i--){try{if(await addDraft(+forms[i].dataset.ndraft,forms[i])){ui.notesDrafts.splice(+forms[i].dataset.ndraft,1);added++;}}catch(err){toast("Couldn't add one: "+err.message);}}render();toast(added?"Directives added":"Nothing added");};
}

/* ---------- boot ---------- */
function syncRoute(){const h=(location.hash||"").slice(1);route=ROUTES.includes(h)?h:(me&&isDesigner()?"projects":"home");window.scrollTo({top:0});}
window.addEventListener("beforeunload",e=>{if(voice&&voice.state!=="saving"){e.preventDefault();e.returnValue="";}});
window.addEventListener("hashchange",()=>{if(voice&&voice.state==="rec")voiceStop();ui.qAsk=false;ui.qBack=null;if(location.hash!=="#conversation")ui.qNew={};else refreshQuestions();summaries=null;syncRoute();ui.editing={};ui.open={};ui.roomEdit=null;ui.roomAdd=false;ui.replyOpen={};ui.stageEdit=null;ui.meetingEdit=false;ui.meetReply=false;ui.meetHist=false;ui.noteEdit=null;ui.notesDrafts=null;ui.notesDrafting=false;render();});
(async function start(){
  try{const p=new URLSearchParams(location.search).get("p");if(p){localStorage.setItem("parla-studio-project",p);history.replaceState(null,"",location.pathname+location.hash);}}catch(e){}
  store=LIVE?new SupabaseStore():new MockStore();
  syncRoute();
  try{const r=await store.init();if(r){me=r.me;project=r.project;if(me){notifs=await store.loadNotifs();store.ensureCred();}}}catch(err){console.error(err);}
  if(!location.hash)syncRoute();
  render();
  if(LIVE)setInterval(async()=>{if(me&&project){try{notifs=await store.loadNotifs();renderNav();}catch(e){}}},60000);
  if(LIVE){store.sb.auth.onAuthStateChange(async(ev)=>{if((ev==="SIGNED_IN"||ev==="INITIAL_SESSION")&&!me){const r=await store.init();if(r){me=r.me;project=r.project;if(me)notifs=await store.loadNotifs();if(!location.hash)syncRoute();render();}}});}
})();
})();
