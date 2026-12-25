
export function Box({row,card,children}){return <div className={row?'shopping-row':card?'shopping-card':'shopping-stack'}>{children}</div>;}
export function Label({heading,strong,warn,children}){
 if(heading)return <h1>{children}</h1>;
 return strong?<strong>{children}</strong>:<span className={warn?'shopping-alert':''}>{children}</span>;
}
export function Field({value,change,placeholder,maxLength=40}){return <input maxLength={maxLength} value={value} onChange={e=>change(e.target.value)} placeholder={placeholder} aria-label={placeholder}/>;}
export function Button({title,action,disabled,active,label}){return <button type="button" aria-label={label||title} disabled={disabled} className={active?'selected':''} onClick={action}>{title}</button>;}

