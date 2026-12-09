// Envoi d'e-mails par SMTP (Brevo, Gmail, OVH…). Sans configuration SMTP :
//  - en local, l'e-mail est affiché dans le terminal ;
//  - en ligne, l'envoi est désactivé (le code de secours reste disponible).
import nodemailer from 'nodemailer';

export function createMailer({ host, port, user, pass, from, production }) {
  if (!host) {
    return {
      enabled: !production,
      async send({ to, subject, text }) {
        if (production) throw Object.assign(new Error('L’envoi d’e-mails n’est pas configuré sur ce site.'), { status: 503 });
        console.log(`\n[e-mail simulé] À : ${to}\nSujet : ${subject}\n${text}\n`);
      },
    };
  }
  const transport = nodemailer.createTransport({ host, port: Number(port || 587), secure: Number(port) === 465, auth: user ? { user, pass } : undefined });
  return {
    enabled: true,
    send: ({ to, subject, text, html }) => transport.sendMail({ from, to, subject, text, html }),
  };
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function resetEmail(link) {
  const text = `Bonjour,

Une réinitialisation du mot de passe de votre compte Nuzlocke de la Faille a été demandée.
Ouvrez ce lien pour choisir un nouveau mot de passe (valable 1 heure, utilisable une seule fois) :

${link}

Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail : votre mot de passe ne change pas.`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;color:#1e2328">
<h2 style="color:#785a28">Nuzlocke de la Faille</h2>
<p>Une réinitialisation du mot de passe de votre compte a été demandée.</p>
<p><a href="${esc(link)}" style="display:inline-block;background:#0b3c48;color:#fff;padding:12px 18px;border-radius:6px;text-decoration:none">Choisir un nouveau mot de passe</a></p>
<p style="color:#666;font-size:13px">Lien valable 1 heure, utilisable une seule fois. Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail : votre mot de passe ne change pas.</p>
</div>`;
  return { subject: 'Réinitialisation de votre mot de passe', text, html };
}
