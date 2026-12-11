const indiaDateOffset = (days = 0) => {
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).reduce((result,part)=>{result[part.type]=part.value;return result;},{});
  const date=new Date(Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day)+Number(days||0)));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth()+1).padStart(2,'0')}-${String(date.getUTCDate()).padStart(2,'0')}`;
};
module.exports={indiaDateOffset};
