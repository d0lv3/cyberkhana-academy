import React from 'react';
import { ShieldCheck } from 'lucide-react';
import CategoryPage from './CategoryPage';

/* ─── Cyber Security 101 ───
 * The goal at the end of the Fundamentals islands. Nothing is published in it
 * yet, so it says so, the way every other empty section does.
 */
const CyberSecurity101Page: React.FC = () => (
  <CategoryPage
    icon={ShieldCheck}
    iconColor="#00a859"
    title={{ en: 'Cyber Security 101', ar: 'الأمن السيبراني 101' }}
    description={{
      en: 'Everything you built in Programming, Operating Systems, and Networking comes together here.',
      ar: 'كل ما بنيته في البرمجة وأنظمة التشغيل والشبكات يلتقي هنا.',
    }}
    modules={[]}
  />
);

export default CyberSecurity101Page;
