export async function api(path:string, options:RequestInit={}) {
  const res=await fetch(path,{...options,headers:{'Content-Type':'application/json',...(options.headers||{})},credentials:'include'});
  const data=await res.json().catch(()=>({success:false,error:'The server returned an invalid response.'}));
  if(!res.ok&&!data.error)data.error='The request could not be completed.';
  return data;
}
