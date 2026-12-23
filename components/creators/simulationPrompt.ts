/* What an AI agent is told so that it writes a file the Studio can read.
 * The rules here and the checks in network-sim/simulationFile.ts describe one
 * format: change them together. */

export const EXAMPLE_FILE = `{
  "format": "cyberkhana-simulation",
  "version": 1,
  "devices": [
    { "id": "laptop", "type": "laptop", "label": { "en": "Staff laptop", "ar": "حاسوب الموظف" }, "ip": "10.0.0.15" },
    { "id": "switch", "type": "switch", "label": { "en": "Office switch", "ar": "مبدّل المكتب" } },
    { "id": "firewall", "type": "firewall", "label": { "en": "Firewall", "ar": "الجدار الناري" }, "subtitle": { "en": "Blocks port 3389", "ar": "يحجب المنفذ 3389" } },
    { "id": "server", "type": "server", "label": { "en": "File server", "ar": "خادم الملفات" }, "ip": "10.0.9.20" }
  ],
  "connections": [
    { "from": "laptop", "to": "switch", "label": { "en": "Cable", "ar": "سلك" } },
    { "from": "switch", "to": "firewall" },
    { "from": "firewall", "to": "server" }
  ],
  "zones": [
    { "label": { "en": "Office", "ar": "المكتب" }, "subtitle": "10.0.0.0/24", "color": "lan", "devices": ["laptop", "switch"] },
    { "label": { "en": "Servers", "ar": "الخوادم" }, "subtitle": "10.0.9.0/24", "color": "dmz", "devices": ["firewall", "server"] }
  ],
  "steps": [
    {
      "title": { "en": "The laptop asks for a file", "ar": "الحاسوب يطلب ملفاً" },
      "description": {
        "en": "File sharing uses port 445. The firewall has a rule that allows it, so the request reaches the server and the file comes back.",
        "ar": "تستخدم مشاركة الملفات المنفذ 445. لدى الجدار الناري قاعدة تسمح به، لذلك يصل الطلب إلى الخادم ويعود الملف."
      },
      "highlight": ["laptop", "server"],
      "notes": { "server": { "en": "Port 445 open", "ar": "المنفذ 445 مفتوح" } },
      "packets": [
        {
          "from": "laptop",
          "to": "server",
          "label": { "en": "Read report.docx", "ar": "طلب report.docx" },
          "color": "request",
          "contents": [
            { "name": { "en": "Protocol", "ar": "البروتوكول" }, "value": "SMB" },
            { "name": { "en": "Destination port", "ar": "منفذ الوجهة" }, "value": "445" }
          ]
        },
        { "from": "server", "to": "laptop", "label": { "en": "File data", "ar": "بيانات الملف" }, "color": "response" }
      ]
    },
    {
      "title": { "en": "Remote desktop is stopped", "ar": "إيقاف سطح المكتب البعيد" },
      "description": {
        "en": "The same laptop now tries port 3389. No rule allows it, so the firewall drops the packet and the server never sees it.",
        "ar": "يجرّب الحاسوب نفسه الآن المنفذ 3389. لا توجد قاعدة تسمح به، فيُسقط الجدار الناري الحزمة ولا يراها الخادم أبداً."
      },
      "highlight": ["laptop", "firewall"],
      "packets": [
        {
          "from": "laptop",
          "to": "server",
          "label": "TCP 3389",
          "color": "blocked",
          "droppedAt": "firewall",
          "contents": [
            { "name": { "en": "Protocol", "ar": "البروتوكول" }, "value": "TCP" },
            { "name": { "en": "Destination port", "ar": "منفذ الوجهة" }, "value": "3389" },
            { "name": { "en": "Firewall rule", "ar": "قاعدة الجدار الناري" }, "value": { "en": "No match: drop", "ar": "لا تطابق: إسقاط" } }
          ]
        }
      ]
    }
  ]
}`;

const RULES = `HOW THE SIMULATION PLAYS
A diagram shows devices joined by connections. The student moves through steps. In each step, labelled packets travel between devices while a title and a short description explain what is happening. Students can click a packet to see its contents.

ANSWER FORMAT
Reply with one JSON object and nothing else. No comments inside it, no commas after the last item in a list. If you can create files, save it as a .json file.

EVERY TEXT can be a plain string, or { "en": "...", "ar": "..." }. Write both languages for anything with words in it. Use a plain string for things that are the same in both, such as "SYN", "443" or "GET /".

TOP LEVEL
- "format": always "cyberkhana-simulation". "version": always 1.
- "devices", "connections", "zones", "steps": lists, described below.

DEVICES (3 to 8 is best, 20 at most)
- "id": short, unique, letters, digits, - or _. Everything else refers to devices by this id.
- "type": one of pc, laptop, phone, server, dns-server, router, switch, firewall, cloud. Use "cloud" for the internet.
- "label": the name under the device, 1 to 3 words.
- "ip": optional. "subtitle": optional, a few words under the name.
- Do not give positions. The Studio places the devices. Only if you are editing a file that already has "x" and "y" (0 to 100), keep them as they are.

CONNECTIONS
- "from", "to": device ids. "label": optional, 1 or 2 words. "style": "solid" (default) or "dashed", for example for Wi-Fi.

ZONES (optional, for areas such as a home network, the internet or a DMZ)
- "label", optional "subtitle" (usually the network range), "color": lan, neutral or dmz.
- "devices": the ids inside the zone. A device belongs to one zone at most.

STEPS (4 to 8 is best)
- "title": under 8 words. "description": 1 to 3 short sentences that explain why, not only what.
- "highlight": ids of the devices this step is about.
- "notes": optional, short texts shown above devices, as { "device-id": text }. At most one or two per step, under 5 words each.
- "packets": the packets that travel in this step, in order. 1 to 4 is best. A step may have none.

PACKETS
- "from", "to": the real sender and the real receiver. The packet follows the connections by itself, so write ONE packet from the laptop to the server, not one for every cable on the way. Use separate packets only when a device really makes a new one.
- "label": 1 to 3 words, such as "SYN" or "DNS query".
- "color": request, response, highlight or blocked.
- "droppedAt": only if the packet is thrown away: the id of the device that does it. It must be on the way or be the receiver. Color alone never stops a packet.
- "leaves": normally leave this out. A reply waits for the packet it answers, and packets with nothing to wait for leave together, like a broadcast. Use "after" to make a packet wait for the one before it, or "with" to make them leave together.
- "subtitle": optional, a very short line that travels under the packet.
- "contents": what a student sees on clicking the packet, 2 to 6 entries, as [{ "name": text, "value": text }]. Protocol, ports, flags, addresses and so on.

QUALITY
- It must be technically correct: real port numbers, real protocol behaviour, the right order of messages.
- Private addresses inside networks (192.168.x.x, 10.x.x.x). For public addresses use only 192.0.2.x, 198.51.100.x or 203.0.113.x, and example names such as shop.example.
- Plain language for a beginner. Explain a term the first time it appears.
- Arabic must read naturally, not word for word. Keep protocol names in English.
- Do not use long dashes or arrow symbols in any text.`;

/** The whole message to give an AI agent. */
export function buildPrompt(topic: string, current?: string): string {
  const about = topic.trim();
  return [
    current
      ? 'Improve an existing network simulation for CyberKhana Academy, a cybersecurity learning site.'
      : 'Write a network simulation for CyberKhana Academy, a cybersecurity learning site.',
    current
      ? `WHAT TO CHANGE\n${about || '(describe the change here)'}\nKeep everything else as it is, and reply with the whole file, not only the changed part.`
      : `WHAT IT SHOULD SHOW\n${about || '(describe the topic here, for example: how ARP finds a MAC address, and how ARP spoofing abuses it)'}`,
    RULES,
    current ? `THE FILE TO CHANGE\n${current.trim()}` : `A COMPLETE EXAMPLE (copy its structure, not its topic)\n${EXAMPLE_FILE}`,
  ].join('\n\n');
}
