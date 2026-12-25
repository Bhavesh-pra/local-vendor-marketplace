import {Linking} from 'react-native';
export {Camera,api,pdf,download,uuid} from './ownerKit';
export const openLink=url=>Linking.openURL(url);
