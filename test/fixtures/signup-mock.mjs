import { registerHooks } from 'node:module';
import { stdin, stderr } from 'node:process';
Object.defineProperty(stdin, 'isTTY', { value: true });
Object.defineProperty(stderr, 'isTTY', { value: true });
const browser = `export const request={};export const chromium={launch:async()=>({newContext:async()=>({newPage:async()=>({goto:async url=>{if(url!=='https://app.lawdmin.com/signup')throw Error('WRONG_SIGNUP_URL')}}),request:{post:async(url,options)=>{if(url!=='https://app.lawdmin.com/api/cli/v1?firm=new-firm'||options.data.action!=='session')throw Error('WRONG_SESSION_REQUEST');const denied=process.env.TEST_SIGNUP_DENIED==='1';return {status:()=>denied?403:200,ok:()=>!denied,json:async()=>denied?{error:{code:'FIRM_ACCESS_REQUIRED'}}:{data:{firm:'new-firm',organizationId:'synthetic-org',userId:'synthetic-user'}}}}}}),close:async()=>{}})};`;
const readline = `export function createInterface(){let count=0;return {question:async()=>['SIGNUP','','new-firm'][count++],close:()=>{}}}`;
registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier === 'playwright') return { url: `data:text/javascript,${encodeURIComponent(browser)}`, shortCircuit: true };
  if (specifier === 'node:readline/promises') return { url: `data:text/javascript,${encodeURIComponent(readline)}`, shortCircuit: true };
  return nextResolve(specifier, context);
} });
