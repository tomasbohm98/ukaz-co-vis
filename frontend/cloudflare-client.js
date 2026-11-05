/* Ukaž co víš — Cloudflare API client (v1)
 * The backend is authoritative. Never calculate score or reveal answer keys here.
 */
export class UkazCloudflareClient {
  constructor({baseUrl, token=null, onError=()=>{}}={}) {
    if (!baseUrl) throw new Error("Chybí URL Cloudflare Workeru.");
    this.baseUrl=baseUrl.replace(/\/+$/,""); this.token=token; this.identityToken=null; this.onError=onError;
  }
  setToken(token){this.token=token;}
  async request(path,{method="GET",body,authToken=this.token}={}) {
    const headers={"Accept":"application/json"};
    if(body!==undefined) headers["Content-Type"]="application/json";
    if(authToken) headers.Authorization="Bearer "+authToken;
    let response;
    try {
      response=await fetch(this.baseUrl+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});
    } catch(e) {
      const err=new Error("Nelze se spojit s herním serverem. Zkontroluj URL Workeru a CORS.");
      this.onError(err); throw err;
    }
    let data={}; try{data=await response.json();}catch{}
    if(!response.ok || data.ok===false) {
      const messages={
        ROOM_NOT_FOUND:"Místnost neexistuje nebo už vypršela.",
        ROOM_NOT_JOINABLE:"Tato místnost už není otevřená.",
        ROOM_FULL:"Místnost je plná.",
        UNAUTHORIZED:"Přihlášení do místnosti vypršelo. Připoj se znovu.",
        HOST_ONLY:"Tuto akci může provést pouze moderátor.",
        BAD_PHASE:"Tuto akci teď nelze provést.",
        TIME_EXPIRED:"Čas na odpověď už vypršel.",
        ALREADY_ANSWERED:"Odpověď už byla odeslána.",
        NOT_BOMB_HOLDER:"Bomba je právě u jiného hráče.",
        DISPLAY_READ_ONLY:"TV obrazovka nemůže ovládat hru."
      };
      const err=new Error(messages[data.error]||data.error||("Chyba serveru ("+response.status+")"));
      err.code=data.error; err.status=response.status; this.onError(err); throw err;
    }
    return data;
  }
  health(){return this.request("/api/health");}
  async ensureIdentity(){
    if(this.identityToken)return this.identityToken;
    const key="ukaz-player-identity-v1";
    let saved=null;
    try{saved=localStorage.getItem(key)}catch{}
    if(saved){
      try{
        const resolved=await this.request("/api/identity",{method:"POST",authToken:saved});
        this.identityToken=resolved.identityToken;
        return this.identityToken;
      }catch(e){
        if(e.code!=="INVALID_IDENTITY"&&e.code!=="UNAUTHORIZED")throw e;
        try{localStorage.removeItem(key)}catch{}
      }
    }
    const created=await this.request("/api/identity",{method:"POST",authToken:null});
    this.identityToken=created.identityToken;
    try{localStorage.setItem(key,this.identityToken)}catch{}
    return this.identityToken;
  }
  async createRoom(name){
    const identity=await this.ensureIdentity();
    return this.request("/api/rooms",{method:"POST",body:{name},authToken:identity});
  }
  async joinRoom(code,name){
    const identity=await this.ensureIdentity();
    return this.request("/api/rooms/"+encodeURIComponent(code)+"/join",{method:"POST",body:{name},authToken:identity});
  }
  state(code){return this.request("/api/rooms/"+encodeURIComponent(code)+"/state");}
  action(code,type,extra={}){return this.request("/api/rooms/"+encodeURIComponent(code)+"/action",{method:"POST",body:{type,...extra}});}
}
