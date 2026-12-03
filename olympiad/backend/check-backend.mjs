import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const base=new URL('../', import.meta.url).pathname;
const properties=new Map(), folders=new Map(), sheets={ 'Работы':{rows:[Array(12).fill('header')]},'Участники':{rows:[Array(7).fill('header')]} };
let nextId=0;
function folder(name){ const id=String(++nextId); const node={id,name,files:[],folders:[],getId(){return id},getName(){return name},getUrl(){return 'https://drive.google.com/folders/'+id},getFoldersByName(n){return iterator(this.folders.filter(v=>v.name===n))},createFolder(n){const f=folder(n);this.folders.push(f);return f},getFilesByName(n){return iterator(this.files.filter(v=>v.name===n))},createFile(blob){const f={...blob,getUrl(){return 'https://drive.google.com/file/'+this.name}};this.files.push(f);return f}}; folders.set(id,node);return node; }
function iterator(items){let i=0;return {hasNext:()=>i<items.length,next:()=>items[i++]}}
const root=folder('Работы'); folders.set('1S-bUbDKcV40K5cjZzij1vUexwa4Tnqoz',root);
for(const sheet of Object.values(sheets))Object.assign(sheet,{getLastRow(){return this.rows.length},appendRow(row){this.rows.push(row)},getRange(row,col,len=1){return {setNumberFormat(){return this},setValue(value){sheet.rows[row-1][col-1]=value;return this},createTextFinder(text){return {matchEntireCell(){return this},findNext(){const found=sheet.rows.slice(row-1,row-1+len).findIndex(r=>r[col-1]===text);return found>=0?{getRow:()=>row+found}:null}}}}}});
const context=vm.createContext({console:{log(){},error(){}},Date,JSON,Object,Array,String,Error,Math,PropertiesService:{getScriptProperties:()=>({getProperty:k=>properties.get(k)||null,setProperty:(k,v)=>properties.set(k,v)})},LockService:{getScriptLock:()=>({tryLock:()=>true,hasLock:()=>true,releaseLock(){}})},DriveApp:{getFolderById:id=>{if(!folders.has(id))throw Error('Missing folder');return folders.get(id)}},SpreadsheetApp:{openById:()=>({getSheetByName:n=>sheets[n],getName:()=> 'Реестр'})},Utilities:{base64Encode:v=>Buffer.from(v).toString('base64'),base64Decode:v=>[...Buffer.from(v,'base64')],computeDigest:(_,v)=>crypto.createHash('sha256').update(v).digest(),DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},newBlob:(data,mime,name)=>({data,mime,name})},HtmlService:{createHtmlOutput:html=>({html,setXFrameOptionsMode(){return this}}),XFrameOptionsMode:{ALLOWALL:'all'}},ContentService:{createTextOutput:text=>({text,setMimeType(){return this}}),MimeType:{JAVASCRIPT:'js',JSON:'json'}}});
vm.runInContext(fs.readFileSync(base+'backend/Code.gs','utf8'),context);
const post=payload=>JSON.parse(context.doPost({parameter:{payload:JSON.stringify(payload)}}).html.match(/postMessage\((.*),"https:\/\/smirnovairina7090-blip.github.io"\)/)[1]);
const id=crypto.randomUUID(),token=crypto.randomUUID()+crypto.randomUUID();
const payload={action:'submit',participantId:id,requestId:crypto.randomUUID(),token,name:'=Проверка',group:'Тестовая группа',trackId:'python-start',taskId:'python-start-1',code:'print(123)\n',files:[],projectUrl:'',origin:'https://smirnovairina7090-blip.github.io'};
assert.equal(post(payload).success,true);assert.equal(sheets['Работы'].rows.length,2);assert.equal(sheets['Работы'].rows[1][2],"'=Проверка");
assert.equal(post(payload).success,true);assert.equal(sheets['Работы'].rows.length,2,'A retry must not duplicate a submission');
assert.equal(post({...payload,requestId:crypto.randomUUID(),token:crypto.randomUUID()+crypto.randomUUID()}).success,false,'Another token cannot use a pupil attempt');
const query={parameter:{action:'receipt',participantId:id,token,requestId:payload.requestId}};
assert.equal(JSON.parse(context.doGet(query).text).found,true);
assert.equal(JSON.parse(context.doGet({parameter:{...query.parameter,token:crypto.randomUUID()+crypto.randomUUID()}}).text).found,false,'Receipts must not leak across attempts');
const anotherId=crypto.randomUUID();
assert.equal(post({...payload,participantId:anotherId,requestId:crypto.randomUUID(),name:'Вторая проверка'}).success,true);
sheets['Участники'].rows.splice(1,2,...sheets['Участники'].rows.slice(1).reverse());
assert.equal(post({...payload,action:'finish',requestId:crypto.randomUUID()}).success,true);
assert.ok(sheets['Участники'].rows.find(row=>row[0]===id)[5],'Finishing must find a participant after teacher sorting');
assert.equal(sheets['Участники'].rows.find(row=>row[0]===anotherId)[5],'','Finishing must not change another pupil row');
assert.equal(post({...payload,requestId:crypto.randomUUID()}).success,false,'Finishing locks the attempt');
assert.equal(post({...payload,participantId:crypto.randomUUID(),requestId:crypto.randomUUID(),trackId:'scratch',taskId:'scratch-1',files:[{name:'bad.sb3',data:Buffer.from('not a project').toString('base64')}]}).success,false);
assert.equal(post({...payload,participantId:crypto.randomUUID(),requestId:crypto.randomUUID(),taskId:'unknown'}).success,false);
const tracks=JSON.parse(fs.readFileSync(base+'tasks.json','utf8')).tracks;
for(const t of tracks)for(const task of t.tasks){const key=JSON.stringify(task.id);assert.equal(vm.runInContext(`Object.hasOwn(TRACKS[${JSON.stringify(t.id)}].tasks,${key})`,context),true);}
console.log('PASS: save, idempotency, ownership, receipt isolation, completion lock, invalid file/task, and all 21 task routes.');
