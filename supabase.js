/* Supabase team collaboration for MCT Setup Assistant */
(() => {
 const $=id=>document.getElementById(id);
 const CONFIG_KEY="mct_supabase_config_v1";
 let client=null,user=null,team=null,rows=[];
 const say=t=>{$("sbMessage").textContent=t||""};
 const toggle=()=>{
  $("sbConfig").classList.toggle("hidden",!!client);
  $("sbAuth").classList.toggle("hidden",!client);
  $("sbLoggedOut").classList.toggle("hidden",!!user);
  $("sbLoggedIn").classList.toggle("hidden",!user);
  if(user)$("sbUser").textContent="로그인: "+user.email;
 };
 async function connect(url,key){
  if(!window.supabase?.createClient)throw new Error("Supabase SDK 로딩 실패. 인터넷 연결을 확인하세요.");
  client=window.supabase.createClient(url,key);
  const {data,error}=await client.auth.getSession();if(error)throw error;
  user=data.session?.user||null;
  client.auth.onAuthStateChange((_event,session)=>{
   user=session?.user||null;toggle();
   if(user)loadTeams().catch(e=>say(e.message));else{team=null;rows=[];renderRows()}
  });
  toggle();if(user)await loadTeams();
 }
 $("sbConnect").onclick=async()=>{
  const url=$("sbUrl").value.trim().replace(/\/$/,""),key=$("sbKey").value.trim();
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)||!key){say("Supabase URL과 공개 키를 확인하세요.");return}
  try{await connect(url,key);localStorage.setItem(CONFIG_KEY,JSON.stringify({url,key}));say("Supabase 연결 완료. 로그인하거나 계정을 만드세요.")}catch(e){client=null;toggle();say("연결 실패: "+e.message)}
 };
 $("sbSignUp").onclick=async()=>{
  try{const {error}=await client.auth.signUp({email:$("sbEmail").value.trim(),password:$("sbPassword").value});if(error)throw error;say("가입 요청 완료. 이메일 인증이 설정된 경우 메일의 링크를 누른 뒤 로그인하세요.")}catch(e){say("가입 실패: "+e.message)}
 };
 $("sbSignIn").onclick=async()=>{
  try{const {data,error}=await client.auth.signInWithPassword({email:$("sbEmail").value.trim(),password:$("sbPassword").value});if(error)throw error;user=data.user;toggle();await loadTeams();say("로그인했습니다.")}catch(e){say("로그인 실패: "+e.message)}
 };
 $("sbSignOut").onclick=async()=>{await client.auth.signOut();user=null;team=null;rows=[];toggle();renderRows();say("로그아웃했습니다.")};
 async function loadTeams(){
  const {data,error}=await client.from("team_members").select("team_id,role,teams(id,name,join_code)").eq("user_id",user.id);
  if(error)throw error;
  const sel=$("teamSelect");sel.innerHTML='<option value="">팀을 선택하세요</option>';
  (data||[]).forEach(m=>{if(m.teams){const o=document.createElement("option");o.value=m.team_id;o.textContent=m.teams.name+" ("+m.role+")";o.dataset.joinCode=m.teams.join_code;sel.appendChild(o)}});
  if(data?.length){const m=(team&&data.find(x=>x.team_id===team.id))||data[0];team={id:m.team_id,name:m.teams.name,role:m.role,join_code:m.teams.join_code};sel.value=team.id;showTeam();await loadRows()}
  else{team=null;rows=[];$("teamInfo").textContent="소속된 팀이 없습니다. 팀을 만들거나 초대 코드로 참가하세요.";renderRows()}
 }
 function showTeam(){if(team)$("teamInfo").textContent="팀 초대 코드: "+team.join_code+" · 팀원에게 안전한 경로로 공유하세요."}
 $("createTeam").onclick=async()=>{
  try{const name=$("teamName").value.trim();if(!name)throw new Error("팀 이름을 입력하세요.");const {error}=await client.rpc("create_team",{team_name:name});if(error)throw error;await loadTeams();say("팀을 만들었습니다. 초대 코드를 팀원에게 공유하세요.")}catch(e){say("팀 생성 실패: "+e.message)}
 };
 $("joinTeam").onclick=async()=>{
  try{const code=$("inviteCode").value.trim();if(!code)throw new Error("초대 코드를 입력하세요.");const {error}=await client.rpc("join_team",{invite_code:code});if(error)throw error;await loadTeams();say("팀에 참가했습니다.")}catch(e){say("팀 참가 실패: "+e.message)}
 };
 $("teamSelect").onchange=async()=>{
  const id=$("teamSelect").value;if(!id){team=null;rows=[];renderRows();return}
  const {data,error}=await client.from("team_members").select("team_id,role,teams(id,name,join_code)").eq("team_id",id).eq("user_id",user.id).single();
  if(error){say(error.message);return}team={id:data.team_id,name:data.teams.name,role:data.role,join_code:data.teams.join_code};showTeam();await loadRows()
 };
 async function loadRows(){
  if(!team)return;const {data,error}=await client.from("mct_setups").select("id,payload,updated_at").eq("team_id",team.id).order("updated_at",{ascending:false});
  if(error)throw error;rows=data||[];renderRows()
 }
 async function store(payload){
  if(!team||!user)throw new Error("로그인하고 팀을 선택하세요.");
  const old=rows.find(r=>r.payload?.part===payload.part&&r.payload?.machine===payload.machine);
  let query;
  if(old)query=client.from("mct_setups").update({payload,updated_at:new Date().toISOString()}).eq("id",old.id).eq("team_id",team.id);
  else query=client.from("mct_setups").insert({team_id:team.id,created_by:user.id,payload});
  const {error}=await query;if(error)throw error;await loadRows()
 }
 $("cloudSave").onclick=async()=>{try{await store(window.mctApp.getData());say("팀 클라우드에 저장했습니다.")}catch(e){say("저장 실패: "+e.message)}};
 $("cloudRefresh").onclick=()=>loadRows().then(()=>say("팀 기록을 새로고침했습니다.")).catch(e=>say(e.message));
 $("syncLocal").onclick=async()=>{
  if(!team){say("먼저 팀을 선택하세요.");return}
  try{let n=0;for(const r of JSON.parse(localStorage.getItem("mctRecords")||"[]")){await store(r);n++}say(n+"개 로컬 기록을 팀 클라우드로 동기화했습니다.")}catch(e){say("동기화 실패: "+e.message)}
 };
 window.mctCloud={save:store,ready:()=>!!(user&&team)};\n function renderRows(){
  const root=$("cloudList");if(!root)return;root.innerHTML="";
  if(!rows.length){root.innerHTML='<p class="small">팀 클라우드에 저장된 세팅이 없습니다.</p>';return}
  rows.forEach((r,i)=>{
   const el=document.createElement("div");el.className="item";
   const title=document.createElement("strong");title.textContent=(r.payload?.part||"이름 없음")+" · "+(r.payload?.machine||"");
   const meta=document.createElement("div");meta.className="small";meta.textContent=(r.payload?.material||"")+" · "+new Date(r.updated_at).toLocaleString("ko-KR");
   const load=document.createElement("button");load.className="secondary";load.textContent="불러오기";load.style.marginTop="8px";
   load.onclick=()=>{window.mctApp.apply(r.payload);document.querySelector('[data-tab="basic"]').click();say("팀 기록을 불러왔습니다.")};
   const del=document.createElement("button");del.className="danger";del.textContent="삭제";del.style.marginLeft="8px";del.onclick=async()=>{if(!confirm("팀 공용 기록을 삭제할까요?"))return;const {error}=await client.from("mct_setups").delete().eq("id",r.id).eq("team_id",team.id);if(error){say("삭제 실패: "+error.message);return}await loadRows();say("삭제했습니다.")};
   el.append(title,meta,load,del);root.appendChild(el)
  })
 }
 (async()=>{try{const cfg=JSON.parse(localStorage.getItem(CONFIG_KEY)||"null");if(cfg){$("sbUrl").value=cfg.url;$("sbKey").value=cfg.key;await connect(cfg.url,cfg.key)}}catch(e){client=null;toggle();say("저장된 Supabase 연결정보를 확인하세요: "+e.message)}})();
})();