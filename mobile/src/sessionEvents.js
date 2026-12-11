const listeners=new Set();
export const subscribeSession=(listener)=>{listeners.add(listener);return()=>listeners.delete(listener);};
export const publishSession=(user)=>listeners.forEach(listener=>listener(user));
