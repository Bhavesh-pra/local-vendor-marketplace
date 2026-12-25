export {Camera} from './ownerKit';
export {api,pdf,download,uuid} from './counterFiles';
export function openLink(url){if(url.startsWith('tel:'))window.location.href=url;else window.open(url,'_blank','noopener,noreferrer')}
