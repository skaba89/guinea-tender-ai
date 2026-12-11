// Provider-independent scheduling policy. No actual delivery or persistent queue.
export function assessNotificationRetry(attempts:number,status:number|null,retryAfterSeconds?:number){
 if(!Number.isInteger(attempts)||attempts<1||attempts>5)throw Error('Invalid attempts');
 if(status!==null&&(!Number.isInteger(status)||status<100||status>599))throw Error('Invalid status');
 if(retryAfterSeconds!==undefined&&(!Number.isInteger(retryAfterSeconds)||retryAfterSeconds<0||retryAfterSeconds>86400))throw Error('Invalid retry interval');
 const transient=status===null||status===408||status===429||(status>=500&&status<=599);
 const retry=transient&&attempts<5;
 return {retry,delaySeconds:retry?Math.max(30*2**(attempts-1),retryAfterSeconds??0):null,deliveryAuthorized:false as const};
}
