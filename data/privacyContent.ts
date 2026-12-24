/* ── The Privacy Policy, as rendered data ──
 *
 * Authoritative text: `legal/PRIVACY.md` at the repo root (English governs; the
 * Arabic below is a convenience translation).
 *
 * Every factual claim here is checkable against the code, and several were
 * written by reading it: there are no third-party analytics and no
 * advertising (the one usage record is our own count of active days,
 * backend/src/utils/activity.ts, kept 400 days), only
 * Google OAuth is implemented, exercise code never leaves the browser, the
 * leaderboard and public-profile projections (routes/leaderboard.ts,
 * routes/users.ts) exclude email and country, and the bio reaches other
 * members only when its owner has switched it on. "Deleting your account" is
 * what backend/src/utils/accountDeletion.ts does, grace period included.
 *
 * "Who we share it with" names every outside host the app sends a browser to:
 * Google sign-in, the YouTube players (on open in lessons, on play on the
 * landing page), the fonts linked from index.html, members' Google photos, and
 * the jsDelivr fallback. A new host in the CSP in vite.config.ts, or a lesson
 * video that stops loading on open, belongs in that list and in "Cookies".
 *
 * If any of that changes, this file is wrong, in both languages, and has to
 * change with it.
 */
import type { BilingualDoc } from './legalTypes';

export const PRIVACY: BilingualDoc = {
  en: {
    title: 'Privacy Policy',
    updated: '24 December 2026',
    version: '2026-12-24',
    intro:
      'This policy explains what CyberKhana Academy collects, what we do with it, and what you can ask us to do about it.',
    callout: {
      heading: 'The short version',
      body: [
        'We collect what we need to run a learning platform and a leaderboard, and nothing else.',
        'We run no third-party analytics and no advertising. Not Google Analytics, not Facebook, not anything. We set one cookie and it exists to keep you signed in. We do keep our own simple count of which days members use the Academy, so we can see how many people are active, and it stays with us. We do not sell your data and we never will.',
        'Some things do load from Google, and you should know which. Videos play through YouTube, and the Academy’s fonts come from Google Fonts. When you open a lesson that has a video, YouTube may set cookies of its own. The section "Who we share it with" below says exactly what each of them sees.',
        'The two things most people do not expect, so they are said plainly here: feedback you leave is not anonymous — creators see your name with it — and if you delete your account, lessons you wrote as a creator stay published. Both are explained below.',
      ],
    },
    sections: [
      {
        h: 'Who is responsible for your data',
        body: [
          'CyberKhana, a cybersecurity education project run from Iraq. CyberKhana is not a registered company yet, so responsibility rests with the people who run it.',
          'For anything about your data — questions, corrections, copies, deletion — write to support@cyberkhana.tech.',
        ],
      },
      {
        h: 'What we collect from Google',
        body: [
          'The Academy has no passwords of its own. You sign in with Google, and Google sends us:',
        ],
        list: [
          'your name;',
          'your email address, which must be verified on Google’s side;',
          'your profile picture;',
          'a Google account identifier, so we recognise you next time.',
        ],
        after: [
          'We do not receive your Google password, and we cannot see anything else in your Google account.',
        ],
      },
      {
        h: 'What you add yourself',
        list: [
          'a display name and optional username;',
          'an optional profile picture, if you upload one instead of using Google’s. We keep only a small square copy of it, without hidden details such as where the photo was taken;',
          'your university, chosen from a list, and your country;',
          'a short bio, which stays private unless you choose to show it on your profile;',
          'links to your accounts elsewhere, such as GitHub, LinkedIn, X, TryHackMe or a website, if you choose to add them;',
          'the name printed on your certificates, which you confirm when you claim one, and whether your university is printed with it;',
          'your language preference (English or Arabic).',
        ],
        after: [
          'All of these are optional except the display name, and you can change or clear them at any time on your profile.',
        ],
      },
      {
        h: 'What the Academy records as you learn',
        list: [
          'which lessons and modules you have completed, and your progress within them;',
          'how much time you have spent learning, in minutes;',
          'your XP and level, your monthly XP, and your position on the leaderboards;',
          'your final exam attempts: when you sat each one, the questions you were given, your answers and your score;',
          'the certificates you have been issued;',
          'when you last signed in;',
          'when you were last active on the Academy, and which days you used it;',
          'whether your account is suspended;',
          'whether you have asked for your account to be deleted, and when;',
          'changes administrators make with the admin tools, such as a role change, a ban, XP given or taken, tags, a picture removed, or a certificate withdrawn: what was changed, for whom, by which administrator, and when;',
          'whether you closed the course suggestion on your dashboard, so it does not come back.',
        ],
        after: [
          'When you rate or comment on content, we store the rating, your comment, your name, which lesson it was about, and the language you wrote it in.',
          'If you are a creator, we also store the content you author and its edit history, the files you upload, and which content permissions and grants you hold.',
          'Technically, we store one authentication cookie and ordinary server logs, including IP address, browser type and the requests made, kept for security and debugging.',
        ],
      },
      {
        h: 'What we do not collect',
        body: [
          'We do not collect your date of birth, phone number, address, payment details or government identifiers. We do not ask for them and you should not send them.',
          'We do not see the code you write. Python, C++ and shell exercises run entirely inside your own browser. Your code is never sent to our servers, so we could not read it even if we wanted to.',
        ],
      },
      {
        h: 'What we use it for',
        list: [
          'your Google name, email, picture and ID: to create your account, sign you in, and recognise you;',
          'your display name, username, picture and university: to show who you are on the leaderboard, on your public profile and beside anything you publish;',
          'your social links, and your bio if you switch it on: to show on your public profile;',
          'your country and language: to personalise the Academy and show it in your language;',
          'your progress, completions and learning time: to track where you are and pick up where you left off;',
          'your XP and level: to show your level and build the leaderboards;',
          'your feedback and ratings: to help creators improve their content;',
          'creator content, uploads and permissions: to publish your content and control who can edit what;',
          'when you were last active and which days you used the Academy: to show administrators how many members are active and coming back, and who was on recently;',
          'the record of administrators’ changes: so administrators can see who changed what, and when;',
          'the dashboard suggestion you closed: so it stays closed on every device;',
          'totals worked out from the records above: to show administrators how the Academy is doing, such as how many members finished each path, how lessons are rated, or how many study at each university. Totals never say who;',
          'the auth cookie: to keep you signed in;',
          'server logs: to keep the service secure, find abuse, and fix faults.',
        ],
        after: [
          'We do not use your data to build advertising profiles, and we do not make automated decisions about you that have legal effects.',
          'We may email you at your Google address about your account or a significant change to the service. We do not send marketing email.',
        ],
      },
      {
        h: 'Cookies',
        body: [
          'We set one cookie. It is an httpOnly authentication cookie that keeps you signed in. It cannot be read by JavaScript in your browser.',
          'We set no advertising cookies and no analytics cookies, which is why the Academy has no cookie banner: the only cookie of ours is the one that makes signing in work.',
          'YouTube may set its own. A lesson that includes a video shows it in a YouTube player, and the player loads as soon as the lesson opens. YouTube may then set cookies in your browser. They belong to YouTube, we cannot read them, and Google uses them as its own privacy policy describes. A lesson without a video loads nothing from YouTube. The introduction video on our front page uses YouTube’s privacy-enhanced player, and loads nothing from YouTube until you press play.',
          'The Academy also uses your browser’s local storage for practical things like your language choice and your place in a lesson. It also keeps a copy of the published courses on your device so the Academy opens quickly, and, if you are a creator, a backup of any change that has not reached our servers yet, until it has. All of that stays on your device.',
        ],
      },
      {
        h: 'Who can see what',
        body: ['Visible to anyone signed in to the Academy, on the leaderboard and on your public profile:'],
        list: [
          'your display name and username;',
          'your profile picture;',
          'your university, if you set one;',
          'your level, XP, monthly XP and rank;',
          'links to your accounts elsewhere, if you add them;',
          'your bio, only if you switch on "Show my bio on my public profile". It is off until you do;',
          'the certificates you hold, unless you switch off "List my certificates on my public profile";',
          'the content you have published as a creator.',
        ],
        after: [
          'Visible to anyone with the link: a certificate is a public page. When you claim a certificate it gets a page of its own, and anyone you give the link to can open it, signed in to the Academy or not. That is what lets an employer check it. The page shows the name you had printed, your username, your university if you asked for it to be printed, the path and its steps, when you finished it, when the certificate was issued, and whether it has been withdrawn. It does not show your score, and nothing on it leads to the rest of your account. Nobody is given the link but you.',
          'A profile picture you upload has a web address of its own, made of random characters. The Academy shows the picture only to signed-in members, but anyone who is given that address can open it. The address stops working when you replace or remove the picture, although a saved copy may still open for up to a day.',
          'Never shown to other members: your email address, your country, your language setting, the Google account you sign in with, when you last signed in or were last active, which days you used the Academy, whether your account is suspended, whether you have asked for it to be deleted, and your learning record beyond your XP, your level and the certificates you hold. Your exam attempts and scores can be seen by administrators, and so can when you last signed in and when you were last active, and the changes administrators have made to your account. The creator of a path sees only totals for its exam, such as how many people passed, never who.',
          'Content you publish as a creator is visible to everyone, credited to your account: your display name, username and picture appear beside it and link to your profile.',
          'Another creator can name you as an author of something you made together. Your display name, username and picture then appear beside it too, and it can be listed on your public profile. Being named does not let you edit it. If you do not want to be named, ask that creator or us to take you off. If you delete your account, you are taken off everything you were named on.',
        ],
      },
      {
        h: 'Feedback is not anonymous',
        emphasis: true,
        body: [
          'When you rate or comment on a lesson, every creator and administrator on the Academy can see your name next to it, along with your rating and your comment.',
          'We are telling you plainly rather than burying it, because most people assume course feedback is anonymous and here it is not. Creators are told they may only use it to improve their content, and may not contact you about it or treat you differently because of it — but the honest position is that they can see who said it.',
          'If you would rather raise something privately, email support@cyberkhana.tech instead of leaving feedback.',
        ],
      },
      {
        h: 'Who we share it with',
        body: [
          'We do not sell your personal data, and we never will. We do not share it with advertisers or data brokers.',
          'It reaches other parties only in these ways:',
        ],
        list: [
          'Google, because you sign in with it. Your use of Google sign-in is also governed by Google’s own privacy policy.',
          'Our hosting provider, which runs the servers the Academy sits on.',
          'Cloudflare, which protects and delivers the Academy’s pages and stores the files uploaded to it, such as profile pictures and lesson images. It sees your IP address and what your browser asks for.',
          'YouTube, for videos. A lesson that includes a video plays it in an embedded YouTube player, which loads when you open the lesson. YouTube is part of Google. It sees your IP address, which video it was, and that you were on the Academy. It may set its own cookies, and if you are signed in to Google in that browser it may connect the video to your Google account. The introduction video on our front page uses YouTube’s privacy-enhanced player and contacts YouTube only once you press play. We send YouTube nothing about your Academy account or your learning, and what it does with what it sees is governed by Google’s privacy policy.',
          'Google Fonts, for the typefaces. Every page of the Academy loads its fonts from Google’s servers, which means Google sees your IP address and that your browser asked for those fonts, whether or not you are signed in. Google says this service sets no cookies. Profile pictures that members kept from their Google account are served by Google in the same way.',
          'A public CDN (jsDelivr), but only as a fallback. The Academy normally serves its Python runtime from its own servers. If that copy is unavailable, your browser fetches it from jsDelivr instead, which means jsDelivr sees your IP address and that you requested that file. It sees nothing about your account or your learning.',
          'When the law requires it, or where we need to protect someone’s safety.',
        ],
      },
      {
        h: 'Where your data is stored',
        body: [
          'The Academy’s servers and database are hosted on a virtual server in Europe, operated by our hosting provider. Uploaded files, such as profile pictures, are stored with Cloudflare.',
          'If you are using the Academy from Iraq or anywhere outside Europe, that means your data is transferred outside your country and stored there. By using the Academy you understand and accept that.',
        ],
      },
      {
        h: 'How long we keep it',
        body: [
          'We keep your account data for as long as your account exists. If you ask for your account to be deleted, we keep it for 7 more days in case you change your mind, and then delete it, as described below. Server logs are kept only as long as they are useful for security and debugging. The record of which days you used the Academy is kept for about 13 months, and each day is deleted after that. So is the record of administrators’ changes. When you replace or remove a profile picture you uploaded, or your account is deleted, that picture is deleted too. If you are a creator, we also keep earlier versions of what you write, so that work overwritten or deleted by mistake can be brought back: up to 20 for each item, each for up to 90 days. Nobody else can read them through the Academy, and they are deleted along with your account.',
        ],
      },
      {
        h: 'Deleting your account',
        emphasis: true,
        body: [
          'You can delete your account yourself, from the bottom of your profile page. You are signed out straight away, on every device, and your account is kept for 7 days in case you change your mind. While it waits, your profile and your place on the leaderboards are hidden from other members.',
          'Signing in again during those 7 days cancels the request, and your account comes back exactly as you left it. If you do not sign in, it is deleted automatically and permanently when the 7 days are up. After that it cannot be recovered.',
          'Administrators can see that you have asked, and when the deletion is due, next to your account in the members list. If you cannot sign in, email support@cyberkhana.tech and we will delete your account for you within 30 days of a request we can verify came from you.',
          'An administrator can also delete an account straight away, as the Terms of Service allow. That takes effect at once, with no waiting period, and deletes and keeps exactly what is listed below.',
          'What is deleted: your name, email address, profile picture, username, university, country, bio, social links, language preference, your public profile, and the link between your account and your Google identity; your learning progress, the record of which days you used the Academy, your XP and your place on the leaderboards; your final exam attempts and your certificates, whose public pages stop working; and anything you wrote as a creator but had not published, such as drafts and content waiting for review, and the earlier versions of your content, along with uploaded files that nothing else uses. Sharing between you and other creators ends. The record of administrators’ changes keeps what was done, but your name and account are taken off it. The leaderboards are worked out from the accounts that exist, so nobody else loses XP; the members below you each move up a place.',
          'What is not deleted, and why:',
        ],
        list: [
          'Content you published as a creator stays. Lessons, modules and paths remain on the Academy under the licence in the Creator Agreement, still carrying the name you wrote them under, but no longer linked to a profile. Other creators’ Paths and Modules are built out of that content, and students are partway through it. If you are a creator, understand this before you publish, not after.',
          'Feedback you left is anonymised. The rating and the comment stay, so creators keep the substance. Your name comes off, and nothing links it to you or to the rest of your feedback any more.',
          'Server logs are not edited. They are kept only as long as they are useful for security and debugging. Records we are required to keep, and records of moderation decisions such as a ban, are retained where we need them.',
        ],
        after: [
          'Deleting your Academy account does not delete your Google account, and does not affect any account you have on the CTF platform, which is a separate service. If you sign in again after your account has been deleted, you start again with a new, empty account.',
        ],
      },
      {
        h: 'Your rights over your data',
        body: ['You can:'],
        list: [
          'see what we hold about you — most of it is on your profile already;',
          'correct it, directly on your profile or by asking us;',
          'get a copy of it in a readable format;',
          'delete it, as described above;',
          'object to a particular use, and we will explain or stop.',
        ],
        after: [
          'Ask at support@cyberkhana.tech. We will not charge you, and we will not make it difficult.',
          'Iraq does not currently have a comprehensive data protection statute of the kind found in the EU. We have written this policy to give you these rights anyway.',
        ],
      },
      {
        h: 'If you are under 18',
        body: [
          'The Academy is for people aged 13 and over, and if you are under 18 you need a parent or guardian’s permission to use it.',
          'We do not knowingly collect data from anyone under 13. If you believe a child under 13 has an account, tell us at support@cyberkhana.tech and we will delete it.',
          'If you are under 18, think before you fill in your profile. Your display name, username, picture and university are shown to other members on the leaderboard and on your profile, and so are any links you add. Your bio stays private unless you choose to show it. You do not have to use your real name or a photo of yourself.',
        ],
      },
      {
        h: 'Security',
        body: [
          'We protect your data with HTTPS everywhere, an httpOnly authentication cookie, rate limiting, role-based access controls, and a re-authentication step before sensitive administrative actions.',
          'Passwords are not a risk here, because we do not have any — Google handles sign-in.',
          'No system is perfectly secure. If we discover a breach affecting your personal data, we will tell affected users what happened, what was exposed, and what to do about it, as quickly as we reasonably can.',
          'If you find a security flaw, please report it to support@cyberkhana.tech — the Terms of Service explain how we handle good-faith reports.',
        ],
      },
      {
        h: 'Changes to this policy',
        body: [
          'We may update this policy. When we do, we will change the "Last updated" date at the top, and for anything significant we will announce it in the Academy.',
          'If a change means we would use data we already hold in a materially different way, we will ask first.',
        ],
      },
      {
        h: 'Language',
        body: [
          'This policy is written in English, and the Arabic translation is provided for convenience. If the two versions disagree, the English version is the one that counts.',
        ],
      },
      {
        h: 'Contact',
        body: ['support@cyberkhana.tech'],
      },
    ],
  },

  ar: {
    title: 'سياسة الخصوصية',
    updated: '٢٤ كانون الأول/ديسمبر ٢٠٢٦',
    version: '2026-12-24',
    intro:
      'تشرح هذه السياسة ما تجمعه أكاديمية سايبر خانة، وما نفعله به، وما يمكنك أن تطلب منا فعله بشأنه.',
    callout: {
      heading: 'النسخة المختصرة',
      body: [
        'نجمع ما نحتاجه لتشغيل منصة تعليمية ولوحة صدارة، ولا شيء غير ذلك.',
        'لا نشغّل أي تحليلات من أطراف خارجية ولا إعلانات. لا Google Analytics ولا Facebook ولا غيرهما. نضع ملف تعريف ارتباط واحدًا فقط، وُجد ليُبقيك مسجَّل الدخول. لكننا نحتفظ بعدٍّ بسيط خاص بنا للأيام التي يستخدم فيها الأعضاء الأكاديمية، لنعرف عدد النشطين منهم، ويبقى هذا العدّ عندنا. ونحن لا نبيع بياناتك ولن نفعل.',
        'لكنّ بعض الأشياء تُحمَّل من Google، ومن حقك أن تعرف ما هي. فالفيديوهات تُعرض عبر YouTube، وخطوط الأكاديمية تأتي من Google Fonts. وعندما تفتح درسًا فيه فيديو، قد يضع YouTube ملفات تعريف ارتباط خاصة به. وقسم «مع مَن نشاركها» أدناه يبيّن بالضبط ما يراه كلٌّ منهما.',
        'أمران لا يتوقّعهما معظم الناس، ولذلك نقولهما هنا بوضوح: التقييمات التي تتركها ليست مجهولة المصدر — يرى مُنشِئو المحتوى اسمك معها — وإذا حذفت حسابك، تبقى الدروس التي كتبتها كمُنشِئ منشورة. وكلاهما مشروح أدناه.',
      ],
    },
    sections: [
      {
        h: 'مَن المسؤول عن بياناتك',
        body: [
          'سايبر خانة، وهو مشروع تعليمي في مجال الأمن السيبراني يُدار من العراق. وسايبر خانة ليست شركة مسجّلة بعد، فالمسؤولية تقع على الأشخاص الذين يديرونها.',
          'ولأي أمر يخصّ بياناتك — استفسار أو تصحيح أو نسخة أو حذف — راسلنا على support@cyberkhana.tech.',
        ],
      },
      {
        h: 'ما نجمعه من Google',
        body: ['ليس لدى الأكاديمية كلمات مرور خاصة بها. أنت تسجّل الدخول عبر Google، وترسل إلينا Google:'],
        list: [
          'اسمك؛',
          'بريدك الإلكتروني، ويجب أن يكون مُوثَّقًا لدى Google؛',
          'صورتك الشخصية؛',
          'معرّف حساب Google، لنتعرّف عليك في المرة القادمة.',
        ],
        after: [
          'ونحن لا نستلم كلمة مرور Google الخاصة بك، ولا يمكننا الاطّلاع على أي شيء آخر في حسابك عليها.',
        ],
      },
      {
        h: 'ما تضيفه أنت',
        list: [
          'اسم معروض، واسم مستخدم اختياري؛',
          'صورة شخصية اختيارية، إن رفعتَ واحدة بدلًا من صورة Google. ولا نحتفظ منها إلا بنسخة مربّعة صغيرة، دون بيانات مخفية مثل مكان التقاط الصورة؛',
          'جامعتك، تختارها من قائمة، وبلدك؛',
          'نبذة قصيرة، تبقى خاصة ما لم تختر إظهارها في ملفك؛',
          'روابط لحساباتك في مواقع أخرى، مثل GitHub وLinkedIn وX وTryHackMe أو موقعك الشخصي، إن اخترت إضافتها؛',
          'الاسم المطبوع على شهاداتك، وتؤكده عند طلب الشهادة، وما إذا كانت جامعتك تُطبع معه؛',
          'لغتك المفضّلة (الإنجليزية أو العربية).',
        ],
        after: [
          'وكل هذه اختيارية عدا الاسم المعروض، ويمكنك تغييرها أو مسحها في أي وقت من ملفك الشخصي.',
        ],
      },
      {
        h: 'ما تسجّله الأكاديمية أثناء تعلّمك',
        list: [
          'الدروس والوحدات التي أكملتها، وتقدّمك داخلها؛',
          'الوقت الذي قضيته في التعلّم، بالدقائق؛',
          'نقاط خبرتك ومستواك، ونقاط خبرتك الشهرية، وموقعك على لوحات الصدارة؛',
          'محاولاتك في الاختبارات النهائية: متى أدّيت كل محاولة، والأسئلة التي عُرضت عليك، وإجاباتك ودرجتك؛',
          'الشهادات التي صدرت لك؛',
          'آخر مرة سجّلت فيها الدخول؛',
          'آخر مرة كنت فيها نشطًا على الأكاديمية، والأيام التي استخدمتها فيها؛',
          'ما إذا كان حسابك معلَّقًا؛',
          'ما إذا كنت قد طلبت حذف حسابك، ومتى؛',
          'التغييرات التي يجريها المشرفون بأدوات الإدارة، كتغيير الدور أو الحظر أو منح نقاط الخبرة أو خصمها أو الوسوم أو إزالة صورة أو سحب شهادة: ما الذي تغيّر، ولمن، وأي مشرف غيّره، ومتى؛',
          'ما إذا كنت قد أغلقت المسار المقترح في لوحتك، حتى لا يعود للظهور.',
        ],
        after: [
          'وعندما تقيّم محتوى أو تعلّق عليه، نخزّن التقييم وتعليقك واسمك والدرس المعني واللغة التي كتبت بها.',
          'وإذا كنت مُنشِئًا، فإننا نخزّن أيضًا المحتوى الذي تؤلّفه وسجلّ تعديلاته، والملفات التي ترفعها، وصلاحيات المحتوى والأذونات التي تملكها.',
          'ومن الناحية التقنية، نخزّن ملف تعريف ارتباط واحدًا للمصادقة، وسجلّات خادم اعتيادية تشمل عنوان IP ونوع المتصفح والطلبات التي جرت، ونحتفظ بها لأغراض الأمان وتصحيح الأعطال.',
        ],
      },
      {
        h: 'ما لا نجمعه',
        body: [
          'لا نجمع تاريخ ميلادك ولا رقم هاتفك ولا عنوانك ولا بيانات الدفع ولا أي معرّفات حكومية. نحن لا نطلبها، ولا ينبغي أن ترسلها.',
          'ولا نرى الشيفرة التي تكتبها. فتمارين Python وC++ والطرفية تعمل بالكامل داخل متصفحك أنت. وشيفرتك لا تُرسل إلى خوادمنا إطلاقًا، فلا نستطيع قراءتها حتى لو أردنا.',
        ],
      },
      {
        h: 'فيمَ نستخدمها',
        list: [
          'اسمك وبريدك وصورتك ومعرّفك من Google: لإنشاء حسابك وتسجيل دخولك والتعرّف عليك؛',
          'اسمك المعروض واسم المستخدم وصورتك وجامعتك: لإظهار مَن أنت على لوحة الصدارة وفي ملفك العام وبجانب ما تنشره؛',
          'روابطك، ونبذتك إن فعّلت إظهارها: لعرضها في ملفك العام؛',
          'بلدك ولغتك: لتخصيص الأكاديمية وعرضها بلغتك؛',
          'تقدّمك وما أكملته ووقت تعلّمك: لتتبّع موضعك ومتابعة ما توقفت عنده؛',
          'نقاط خبرتك ومستواك: لإظهار مستواك وبناء لوحات الصدارة؛',
          'تقييماتك وتعليقاتك: لمساعدة المُنشِئين على تحسين محتواهم؛',
          'محتوى المُنشِئ والملفات المرفوعة والصلاحيات: لنشر محتواك وضبط مَن يمكنه التعديل؛',
          'آخر نشاط لك والأيام التي استخدمت فيها الأكاديمية: لنُري المشرفين عدد الأعضاء النشطين ومن يعود منهم، ومن دخل مؤخرًا؛',
          'سجلّ تغييرات المشرفين: ليعرف المشرفون من غيّر ماذا، ومتى؛',
          'الاقتراح الذي أغلقته في لوحتك: ليبقى مغلقًا على كل أجهزتك؛',
          'أعداد إجمالية تُحسب من السجلات السابقة: لنُري المشرفين حال الأكاديمية، كعدد من أنهوا كل مسار، وتقييم الدروس، وعدد من يدرسون في كل جامعة. ولا تذكر هذه الأعداد أحدًا باسمه؛',
          'ملف تعريف ارتباط المصادقة: لإبقائك مسجَّل الدخول؛',
          'سجلّات الخادم: للحفاظ على أمان الخدمة ورصد إساءة الاستخدام وإصلاح الأعطال.',
        ],
        after: [
          'ولا نستخدم بياناتك لبناء ملفات إعلانية، ولا نتخذ بشأنك قرارات آلية ذات أثر قانوني.',
          'وقد نراسلك على بريدك في Google بخصوص حسابك أو تغيير جوهري في الخدمة. ولا نرسل رسائل تسويقية.',
        ],
      },
      {
        h: 'ملفات تعريف الارتباط',
        body: [
          'نضع ملفًا واحدًا. وهو ملف مصادقة من نوع httpOnly يُبقيك مسجَّل الدخول، ولا يمكن لجافاسكربت في متصفحك قراءته.',
          'ولا نضع ملفات إعلانية ولا تحليلية، ولهذا لا تعرض الأكاديمية لافتة موافقة على الارتباطات: فالملف الوحيد الذي نضعه نحن هو الذي يجعل تسجيل الدخول يعمل.',
          'لكنّ YouTube قد يضع ملفاته الخاصة. فالدرس الذي يتضمّن فيديو يعرضه في مشغّل YouTube، ويُحمَّل المشغّل فور فتح الدرس. وعندها قد يضع YouTube ملفات تعريف ارتباط في متصفحك. وهذه الملفات تخصّ YouTube، ولا نستطيع قراءتها، وتستخدمها Google وفق سياسة الخصوصية الخاصة بها. أما الدرس الذي لا فيديو فيه فلا يُحمِّل شيئًا من YouTube. والفيديو التعريفي في صفحتنا الرئيسية يستخدم مشغّل YouTube المعزِّز للخصوصية، ولا يُحمَّل شيء من YouTube قبل أن تضغط على التشغيل.',
          'كما تستخدم الأكاديمية التخزين المحلي في متصفحك لأمور عملية مثل اختيارك للغة وموضعك في الدرس. وتحتفظ أيضًا على جهازك بنسخة من الدورات المنشورة لتفتح الأكاديمية بسرعة، وإذا كنت مُنشِئًا فبنسخة احتياطية من أي تغيير لم يصل إلى خوادمنا بعد، إلى أن يصل. وكل ذلك يبقى على جهازك.',
        ],
      },
      {
        h: 'مَن يرى ماذا',
        body: ['يظهر لكل مَن سجّل الدخول إلى الأكاديمية، على لوحة الصدارة وفي ملفك العام:'],
        list: [
          'اسمك المعروض واسم المستخدم؛',
          'صورتك الشخصية؛',
          'جامعتك، إن حدّدتها؛',
          'مستواك ونقاط خبرتك ونقاط خبرتك الشهرية ومرتبتك؛',
          'روابط حساباتك في مواقع أخرى، إن أضفتها؛',
          'نبذتك، فقط إذا فعّلت خيار «أظهر نبذتي في ملفي العام». وهو مطفأ حتى تفعّله؛',
          'الشهادات التي تحملها، ما لم تُطفئ خيار «عرض شهاداتي في ملفي العام»؛',
          'المحتوى الذي نشرته كمُنشِئ.',
        ],
        after: [
          'ويظهر لكل مَن يملك الرابط: الشهادة صفحة علنية. عندما تطلب شهادة تصير لها صفحة خاصة، ويستطيع كل من تعطيه رابطها أن يفتحها، سواء سجّل الدخول إلى الأكاديمية أم لا. وهذا ما يتيح لجهة العمل التحقق منها. تعرض الصفحة الاسم الذي طلبت طباعته، واسم المستخدم، وجامعتك إن طلبت طباعتها، والمسار وخطواته، ومتى أنهيته، ومتى صدرت الشهادة، وما إذا كانت قد سُحبت. ولا تعرض درجتك، ولا يقود شيء فيها إلى بقية حسابك. ولا يُعطى الرابط لأحد سواك.',
          'وللصورة الشخصية التي ترفعها عنوان خاص بها على الويب، مكوَّن من أحرف عشوائية. ولا تعرض الأكاديمية الصورة إلا للأعضاء المسجَّلين، لكن كل من يُعطى ذلك العنوان يستطيع فتحها. ويتوقف العنوان عن العمل حين تستبدل الصورة أو تزيلها، وإن كانت نسخة محفوظة منها قد تبقى تُفتح مدة يوم على الأكثر.',
          'ولا يظهر للأعضاء الآخرين أبدًا: بريدك الإلكتروني، وبلدك، وإعداد لغتك، وحساب Google الذي تسجّل الدخول به، ووقت آخر تسجيل دخول لك وآخر نشاط لك، والأيام التي استخدمت فيها الأكاديمية، وما إذا كان حسابك معلَّقًا، وما إذا كنت قد طلبت حذفه، وسجلّ تعلّمك فيما عدا نقاط خبرتك ومستواك والشهادات التي تحملها. أما محاولاتك في الاختبارات ودرجاتك فيستطيع المشرفون رؤيتها، وكذلك وقت آخر تسجيل دخول لك وآخر نشاط لك، والتغييرات التي أجراها المشرفون على حسابك. ولا يرى كاتب المسار عن اختباره إلا الأعداد الإجمالية، كعدد الناجحين، لا أسماءهم.',
          'والمحتوى الذي تنشره كمُنشِئ مرئي للجميع، ويُنسب إلى حسابك: يظهر بجانبه اسمك المعروض واسم المستخدم وصورتك، مع رابط إلى ملفك.',
          'ويستطيع مُنشِئ آخر أن يذكرك مؤلفًا لمحتوى أعددتماه معًا، فيظهر بجانبه اسمك المعروض واسم المستخدم وصورتك أيضًا، وقد يُدرج في ملفك العام. ولا يمنحك ذلك صلاحية تعديله. إن لم ترغب في أن يُذكر اسمك، فاطلب من ذلك المُنشِئ أو منّا إزالته. وإن حذفت حسابك، أُزيل اسمك من كل محتوى ذُكرت فيه.',
        ],
      },
      {
        h: 'التقييمات ليست مجهولة المصدر',
        emphasis: true,
        body: [
          'عندما تقيّم درسًا أو تعلّق عليه، يستطيع كل مُنشِئ محتوى وكل مشرف في الأكاديمية رؤية اسمك بجانب التقييم والتعليق.',
          'ونقول لك ذلك صراحةً بدل إخفائه، لأن معظم الناس يفترضون أن تقييم الدروس مجهول المصدر، وهو هنا ليس كذلك. والمُنشِئون مُلزَمون بألّا يستخدموه إلا لتحسين محتواهم، وبألّا يراسلوك بشأنه أو يعاملوك معاملة مختلفة بسببه — لكن الحقيقة الصريحة أنهم يستطيعون رؤية مَن كتبه.',
          'وإذا فضّلت طرح أمر ما بصورة خاصة، فراسلنا على support@cyberkhana.tech بدلًا من ترك تقييم.',
        ],
      },
      {
        h: 'مع مَن نشاركها',
        body: [
          'نحن لا نبيع بياناتك الشخصية ولن نفعل، ولا نشاركها مع معلنين أو وسطاء بيانات.',
          'ولا تصل إلى أطراف أخرى إلا بهذه الطرق:',
        ],
        list: [
          'Google، لأنك تسجّل الدخول عبرها. واستخدامك لتسجيل الدخول عبر Google يخضع أيضًا لسياسة الخصوصية الخاصة بها.',
          'مزوّد الاستضافة لدينا، وهو الذي يشغّل الخوادم التي تعمل عليها الأكاديمية.',
          'Cloudflare، وهي التي تحمي صفحات الأكاديمية وتوصلها، وتُخزَّن لديها الملفات المرفوعة، مثل الصور الشخصية وصور الدروس. وهي ترى عنوان IP الخاص بك وما يطلبه متصفحك.',
          'YouTube، لعرض الفيديوهات. فالدرس الذي يتضمّن فيديو يعرضه في مشغّل YouTube مضمَّن في الصفحة، يُحمَّل عند فتح الدرس. وYouTube تابع لشركة Google. وهو يرى عنوان IP الخاص بك، وأيّ فيديو حُمِّل، وأنك كنت على الأكاديمية. وقد يضع ملفات تعريف ارتباط خاصة به، وإذا كنت مسجَّل الدخول إلى Google في ذلك المتصفح فقد يربط الفيديو بحسابك عليها. أما الفيديو التعريفي في صفحتنا الرئيسية فيستخدم مشغّل YouTube المعزِّز للخصوصية، ولا يتصل بـ YouTube إلا بعد أن تضغط على التشغيل. ونحن لا نرسل إلى YouTube شيئًا عن حسابك في الأكاديمية أو عن تعلّمك، وما يفعله بما يراه يخضع لسياسة الخصوصية الخاصة بـ Google.',
          'Google Fonts، للخطوط. فكل صفحة في الأكاديمية تُحمِّل خطوطها من خوادم Google، ما يعني أن Google ترى عنوان IP الخاص بك وأن متصفحك طلب تلك الخطوط، سواء كنت مسجَّل الدخول أم لا. وتقول Google إن هذه الخدمة لا تضع ملفات تعريف ارتباط. والصور الشخصية التي أبقاها الأعضاء من حساباتهم على Google تُقدَّم من خوادم Google بالطريقة نفسها.',
          'شبكة توزيع محتوى عامة (jsDelivr)، وذلك كخيار احتياطي فقط. فالأكاديمية تقدّم بيئة تشغيل Python من خوادمها عادةً، وإذا لم تكن تلك النسخة متاحة، يجلبها متصفحك من jsDelivr بدلًا منها، ما يعني أن jsDelivr ترى عنوان IP الخاص بك وأنك طلبت ذلك الملف. وهي لا ترى شيئًا عن حسابك أو تعلّمك.',
          'وعندما يقتضي القانون ذلك، أو حين نحتاج إلى حماية سلامة شخص ما.',
        ],
      },
      {
        h: 'أين تُخزَّن بياناتك',
        body: [
          'خوادم الأكاديمية وقاعدة بياناتها مستضافة على خادم افتراضي في أوروبا، يشغّله مزوّد الاستضافة لدينا. أما الملفات المرفوعة، مثل الصور الشخصية، فتُخزَّن لدى Cloudflare.',
          'وإذا كنت تستخدم الأكاديمية من العراق أو من أي مكان خارج أوروبا، فهذا يعني أن بياناتك تُنقل خارج بلدك وتُخزَّن هناك. وباستخدامك الأكاديمية فإنك تدرك ذلك وتقبله.',
        ],
      },
      {
        h: 'مدة الاحتفاظ بها',
        body: [
          'نحتفظ ببيانات حسابك ما دام حسابك قائمًا. وإذا طلبت حذف حسابك، نحتفظ به ٧ أيام أخرى تحسّبًا لتغيير رأيك، ثم نحذفه، على النحو المبيّن أدناه. أما سجلّات الخادم فنحتفظ بها فقط ما دامت مفيدة لأغراض الأمان وتصحيح الأعطال. ونحتفظ بسجلّ الأيام التي استخدمت فيها الأكاديمية نحو ١٣ شهرًا، ثم يُحذف كل يوم منه بعد ذلك، وكذلك سجلّ تغييرات المشرفين. وحين تستبدل صورة شخصية رفعتها أو تزيلها، أو يُحذف حسابك، تُحذف تلك الصورة أيضًا. وإذا كنت مُنشِئًا، فنحتفظ أيضًا بالنسخ السابقة مما تكتبه، حتى يمكن استعادة ما يُستبدل أو يُحذف بالخطأ: ما يصل إلى ٢٠ نسخة لكل عنصر، وكل نسخة لمدة تصل إلى ٩٠ يومًا. ولا يمكن لأحد غيرك قراءتها عبر الأكاديمية، وتُحذف مع حسابك.',
        ],
      },
      {
        h: 'حذف حسابك',
        emphasis: true,
        body: [
          'يمكنك حذف حسابك بنفسك من أسفل صفحة ملفك الشخصي. يُسجَّل خروجك فورًا من جميع الأجهزة، ونحتفظ بحسابك ٧ أيام تحسّبًا لتغيير رأيك. وخلال هذه المدة يُخفى ملفك وموقعك على لوحات الصدارة عن الأعضاء الآخرين.',
          'وتسجيل دخولك مجددًا خلال هذه الأيام السبعة يلغي الطلب، فيعود حسابك كما تركته تمامًا. وإن لم تسجّل الدخول، يُحذف حسابك تلقائيًا ونهائيًا عند انقضائها، ولا يمكن استرجاعه بعد ذلك.',
          'ويستطيع المشرفون أن يروا أنك طلبت الحذف، وموعد تنفيذه، بجانب حسابك في قائمة الأعضاء. وإذا لم تتمكن من تسجيل الدخول، فراسلنا على support@cyberkhana.tech وسنحذف حسابك خلال ٣٠ يومًا من طلبٍ نتحقق من صدوره عنك.',
          'ويجوز للمشرف أيضًا حذف حساب فورًا، على النحو الذي تسمح به شروط الخدمة. ويسري ذلك في الحال دون مدة انتظار، ويحذف ويُبقي بالضبط ما هو مبيّن أدناه.',
          'ما يُحذف: اسمك وبريدك الإلكتروني وصورتك الشخصية واسم المستخدم وجامعتك وبلدك ونبذتك وروابطك ولغتك المفضّلة وملفك العام، والرابط بين حسابك وهويتك على Google؛ وتقدّمك في التعلّم وسجلّ الأيام التي استخدمت فيها الأكاديمية ونقاط خبرتك وموقعك على لوحات الصدارة؛ ومحاولاتك في الاختبارات النهائية وشهاداتك التي تتوقف صفحاتها العامة عن العمل؛ وكل ما كتبته كمُنشِئ ولم تنشره، كالمسودّات والمحتوى الذي ينتظر المراجعة، والنسخ السابقة من محتواك، مع الملفات المرفوعة التي لا يستخدمها شيء آخر. وتنتهي المشاركة بينك وبين المُنشِئين الآخرين. ويبقى في سجلّ تغييرات المشرفين ما جرى، لكن يُزال منه اسمك وحسابك. ولوحات الصدارة تُحسب من الحسابات الموجودة، فلا يخسر أحد غيرك شيئًا من نقاط خبرته، ويتقدّم كل من كان بعدك مرتبة واحدة.',
          'وما لا يُحذف، ولماذا:',
        ],
        list: [
          'المحتوى الذي نشرته كمُنشِئ يبقى. فالدروس والوحدات والمسارات تظلّ على الأكاديمية بموجب الترخيص الوارد في اتفاقية المُنشِئ، حاملةً الاسم الذي كتبتها به، لكن دون رابط إلى أي ملف شخصي. ومسارات ووحدات مُنشِئين آخرين مبنيّة على ذلك المحتوى، وهناك طلاب في منتصفه. فإن كنت مُنشِئًا، افهم هذا قبل أن تنشر لا بعده.',
          'التقييمات التي تركتها تُجهَّل. يبقى التقييم والتعليق ليحتفظ المُنشِئون بمضمونهما، ويُزال اسمك، فلا يعود شيء يربطها بك أو بباقي تقييماتك.',
          'سجلّات الخادم لا تُعدَّل، ونحتفظ بها فقط ما دامت مفيدة لأغراض الأمان وتصحيح الأعطال. والسجلّات التي يلزمنا الاحتفاظ بها، وسجلّات قرارات الإشراف كالحظر، نحتفظ بها حيث نحتاج إليها.',
        ],
        after: [
          'وحذف حسابك في الأكاديمية لا يحذف حسابك على Google، ولا يؤثر على أي حساب لك على منصة التحديات، فهي خدمة منفصلة. وإذا سجّلت الدخول بعد حذف حسابك، فستبدأ من جديد بحساب جديد فارغ.',
        ],
      },
      {
        h: 'حقوقك تجاه بياناتك',
        body: ['يمكنك أن:'],
        list: [
          'تطّلع على ما نحتفظ به عنك — ومعظمه موجود في ملفك الشخصي أصلًا؛',
          'تصحّحه، مباشرةً من ملفك الشخصي أو بطلب منّا؛',
          'تحصل على نسخة منه بصيغة قابلة للقراءة؛',
          'تحذفه، على النحو المبيّن أعلاه؛',
          'تعترض على استخدام معيّن، وسنشرح أو نتوقف.',
        ],
        after: [
          'اطلب ذلك على support@cyberkhana.tech. لن نتقاضى منك شيئًا، ولن نُصعّب الأمر عليك.',
          'ولا يوجد في العراق حاليًا قانون شامل لحماية البيانات من النوع المعمول به في الاتحاد الأوروبي. وقد كتبنا هذه السياسة لنمنحك هذه الحقوق على أي حال.',
        ],
      },
      {
        h: 'إذا كان عمرك دون ١٨',
        body: [
          'الأكاديمية مخصّصة لمن بلغ ١٣ عامًا فأكثر، وإذا كان عمرك دون ١٨ فأنت بحاجة إلى إذن أحد والديك أو وليّ أمرك لاستخدامها.',
          'ولا نجمع عن علم بيانات أي شخص دون ١٣ عامًا. وإذا كنت تعتقد أن طفلًا دون ١٣ يملك حسابًا، فأخبرنا على support@cyberkhana.tech وسنحذفه.',
          'وإذا كان عمرك دون ١٨، ففكّر قبل أن تملأ ملفك الشخصي. فاسمك المعروض واسم المستخدم وصورتك وجامعتك تظهر للأعضاء الآخرين على لوحة الصدارة وفي ملفك، وكذلك أي روابط تضيفها. وتبقى نبذتك خاصة ما لم تختر إظهارها. ولستَ مضطرًا لاستخدام اسمك الحقيقي أو صورة لك.',
        ],
      },
      {
        h: 'الأمان',
        body: [
          'نحمي بياناتك باستخدام HTTPS في كل مكان، وملف مصادقة من نوع httpOnly، وتحديد لمعدّل الطلبات، وضوابط وصول قائمة على الأدوار، وخطوة إعادة مصادقة قبل الإجراءات الإدارية الحسّاسة.',
          'وكلمات المرور ليست مصدر خطر هنا، لأننا لا نملك أيًّا منها — فـ Google تتولّى تسجيل الدخول.',
          'ولا يوجد نظام آمن تمامًا. وإذا اكتشفنا خرقًا يمسّ بياناتك الشخصية، فسنُعلم المتأثرين بما حدث وبما انكشف وبما ينبغي فعله حياله، بأسرع ما نستطيع.',
          'وإذا وجدت ثغرة أمنية، فأبلغنا بها على support@cyberkhana.tech — وشروط الخدمة تشرح كيف نتعامل مع البلاغات المقدَّمة بحسن نية.',
        ],
      },
      {
        h: 'التغييرات على هذه السياسة',
        body: [
          'قد نحدّث هذه السياسة. وعندما نفعل، سنغيّر تاريخ «آخر تحديث» في الأعلى، وسنعلن عن أي تغيير جوهري داخل الأكاديمية.',
          'وإذا كان التغيير يعني أننا سنستخدم بيانات نحتفظ بها أصلًا بطريقة مختلفة جوهريًا، فسنستأذنك أولًا.',
        ],
      },
      {
        h: 'اللغة',
        body: [
          'كُتبت هذه السياسة بالإنجليزية، وهذه ترجمة عربية مقدَّمة للتيسير. وإذا اختلفت النسختان، فالنسخة الإنجليزية هي المُلزِمة.',
        ],
      },
      {
        h: 'التواصل',
        body: ['support@cyberkhana.tech'],
      },
    ],
  },
};
