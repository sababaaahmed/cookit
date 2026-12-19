import { io } from 'socket.io-client';
let s = null;
export const socket = () => (s ||= io({ withCredentials: true }));
export const closeSocket = () => { s?.disconnect(); s = null; };
