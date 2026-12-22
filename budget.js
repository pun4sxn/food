import {createHash,createHmac,timingSafeEqual} from 'node:crypto'
const key='food:household:v1'
const equal=(a,b)=>timingSafeEqual(...[a,b].map(x=>createHash('sha256').update(String(x)).digest()))
const passwords=()=>[process.env.PASSWORD_1,process.env.PASSWORD_2]
const sign=(text,p)=>createHmac('sha256',p).update('budget-v1:'+text).digest('hex')
async function redis(...args){
 const url=process.env.UPSTASH_REDIS_REST_URL,token=process.env.UPSTASH_REDIS_REST_TOKEN
 if(!url||!token)throw Error('config')
 const r=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(8000)})
 if(!r.ok)throw Error('storage')
 const body=await r.json()
 if(body.error||!('result'in body))throw Error('storage')
 return body.result
}
const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<1e10
const dateOk=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d&&d<=new Date(Date.now()+25200000).toISOString().slice(0,10)
function row(x){
 if(!x||typeof x!=='object')return null
 const {id,recipient=-1,person=-1,place='',cat,amount,date,items=[]}=x
 if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)||![-1,0,1,2].includes(recipient)||![-1,0,1].includes(person)||typeof place!=='string'||place.length>70||!Number.isInteger(cat)||cat<0||cat>5||!valid(amount)||!amount||!dateOk(date))return null
 if(!Array.isArray(items)||items.length>150||items.some(i=>!i||typeof i.name!=='string'||!i.name.trim()||i.name.length>90||!Number.isFinite(i.qty)||i.qty<=0||i.qty>10000||!valid(i.amount)||!i.amount||!Number.isInteger(i.group)||i.group<0||i.group>12)||items.reduce((v,i)=>v+i.amount,0)>amount)return null
 return {id,recipient,person,place,cat,amount,date,items:items.map(({name,qty,amount,group})=>({name,qty,amount,group}))}
}
const namesOk=a=>Array.isArray(a)&&a.length===2&&a.every(n=>typeof n==='string'&&n.trim()&&n.length<=24)
const styleOk=a=>Array.isArray(a)&&a.length===3&&a.every((v,i)=>Number.isInteger(v)&&v>=(i===2?45:0)&&v<=100)
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store')
 const send=(status,obj={})=>res.status(status).json(obj)
 const pw=passwords()
 if(pw.some(x=>!x||x.length<20)||pw[0]===pw[1]||!process.env.UPSTASH_REDIS_REST_URL||!process.env.UPSTASH_REDIS_REST_TOKEN)return send(503,{error:'config'})
 const op=req.body||{}
 if(!['GET','POST'].includes(req.method))return send(405)
 if(req.method==='POST'&&(!req.headers['content-type']?.startsWith('application/json')||req.headers['sec-fetch-site']==='cross-site'))return send(403)
 const cookie=(v,max)=>res.setHeader('Set-Cookie','__Host-food='+v+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+max)
 try{
 if(req.method==='POST'&&op.logout){cookie('',0);return send(200)}
 if(req.method==='POST'&&typeof op.password==='string'){
 const ip=String(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||'unknown').split(',')[0]
 const bucket=key+':login:'+sign(ip,pw[0]).slice(0,20)
 if(await redis('EVAL',"local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],300) end; return n",1,bucket)>15)return send(429)
 const user=pw.findIndex(v=>equal(v,op.password))
 if(user<0)return send(401)
 const text=user+'.'+(Date.now()+2592000000)
 cookie(text+'.'+sign(text,pw[user]),2592000)
 return send(200,{user})
 }
 const match=(req.headers.cookie||'').match(/(?:^|;\s*)__Host-food=([01])\.(\d+)\.([a-f0-9]{64})(?:;|$)/)
 if(!match||Number(match[2])<=Date.now()||!equal(match[3],sign(match[1]+'.'+match[2],pw[+match[1]])))return send(401)
 for(let attempt=0;attempt<5;attempt++){
 const raw=await redis('GET',key)
 let data=raw===null?{names:['linlin','ivani'],limit:0,rows:[]}:JSON.parse(raw)
 if(req.method==='GET')return send(200,data)
 if(op.restore){
 const b=op.restore
 if(data.rows.length)return send(409)
 if(!Array.isArray(b.rows)||!namesOk(b.names)||!valid(b.limit))return send(400)
 const rows=b.rows.map(row)
 if(rows.includes(null)||new Set(rows.map(x=>x.id)).size!==rows.length)return send(400)
 data={rows,names:b.names,limit:b.limit,...(styleOk(b.style)?{style:b.style}:{})}
 }else if(op.row){
 const r=row(op.row);if(!r)return send(400)
 data.rows=[r,...data.rows.filter(x=>x.id!==r.id)]
 }else if(op.remove)data.rows=data.rows.filter(x=>x.id!==op.remove)
 else if(styleOk(op.style))data.style=op.style
 else if(namesOk(op.names)&&valid(op.limit)){data.names=op.names;data.limit=op.limit}
 else return send(400)
 const value=JSON.stringify(data)
 if(Buffer.byteLength(value)>1500000)return send(413)
 const ok=await redis('EVAL',"local prev=redis.call('GET',KEYS[1]) or ''; if prev~=ARGV[1] then return 0 end; redis.call('SET',KEYS[1],ARGV[2]);return 1",1,key,raw||'',value)
 if(ok===1)return send(200,data)
 }
 return send(409)
 }catch{return send(502,{error:'storage'})}
}
