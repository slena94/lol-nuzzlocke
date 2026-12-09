// Génère une valeur aléatoire pour SESSION_SECRET.
import crypto from 'node:crypto';
console.log(crypto.randomBytes(48).toString('base64url'));
