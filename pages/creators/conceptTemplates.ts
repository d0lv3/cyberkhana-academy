/**
 * What the concept editor's template buttons insert, in the language the
 * lesson is written in. The structure mirrors the built-in lessons.
 *
 * Every program here runs as it stands: a creator who inserts one and presses
 * Run should see output, not a compile error.
 */

import type { RunnerLanguage } from '../../components/code-editor/runners';

interface LanguageSample {
  /** Prints "Hello, CyberKhana!". */
  hello: string;
  /** Prints "Welcome, Analyst". */
  bigger: string;
  /** The same as `hello`, with a comment telling the student to start there. */
  lessonStarter: string;
  /** Runs, and prints nothing yet. */
  challengeStarter: string;
  /** What a new lesson's code box holds before anything is inserted. */
  blank: string;
  /** The challenge's first rule: how this language prints. */
  printRule: string;
}

const SAMPLES: Record<RunnerLanguage, LanguageSample> = {
  python: {
    hello: `print("Hello, CyberKhana!")`,
    bigger: `# A slightly bigger example
name = "Analyst"
print("Welcome,", name)`,
    lessonStarter: `# Try the example from the lesson
print("Hello, CyberKhana!")
`,
    challengeStarter: `# Challenge: read the instructions on the left.
# Write your code below:

`,
    blank: '# Write your code here\n',
    printRule: 'Use the `print()` function',
  },

  c: {
    hello: `#include <stdio.h>

int main() {
    printf("Hello, CyberKhana!\\n");
    return 0;
}`,
    bigger: `#include <stdio.h>

int main() {
    // A slightly bigger example
    char name[] = "Analyst";
    printf("Welcome, %s\\n", name);
    return 0;
}`,
    lessonStarter: `#include <stdio.h>

int main() {
    // Try the example from the lesson
    printf("Hello, CyberKhana!\\n");
    return 0;
}
`,
    challengeStarter: `#include <stdio.h>

int main() {
    // Challenge: read the instructions on the left.
    // Write your code below:

    return 0;
}
`,
    blank: '// Write your code here\n',
    printRule: 'Use `printf`, and end each line with `\\n`',
  },

  cpp: {
    hello: `#include <iostream>
using namespace std;

int main() {
    cout << "Hello, CyberKhana!" << endl;
    return 0;
}`,
    bigger: `#include <iostream>
#include <string>
using namespace std;

int main() {
    // A slightly bigger example
    string name = "Analyst";
    cout << "Welcome, " << name << endl;
    return 0;
}`,
    lessonStarter: `#include <iostream>
using namespace std;

int main() {
    // Try the example from the lesson
    cout << "Hello, CyberKhana!" << endl;
    return 0;
}
`,
    challengeStarter: `#include <iostream>
using namespace std;

int main() {
    // Challenge: read the instructions on the left.
    // Write your code below:

    return 0;
}
`,
    blank: '// Write your code here\n',
    printRule: 'Use `cout`, and end each line with `endl`',
  },

  rust: {
    hello: `fn main() {
    println!("Hello, CyberKhana!");
}`,
    bigger: `fn main() {
    // A slightly bigger example
    let name = "Analyst";
    println!("Welcome, {}", name);
}`,
    lessonStarter: `fn main() {
    // Try the example from the lesson
    println!("Hello, CyberKhana!");
}
`,
    challengeStarter: `fn main() {
    // Challenge: read the instructions on the left.
    // Write your code below:

}
`,
    blank: '// Write your code here\n',
    printRule: 'Use the `println!` macro',
  },

  bash: {
    hello: `echo "Hello, CyberKhana!"`,
    bigger: `# A slightly bigger example
name="Analyst"
echo "Welcome, $name"`,
    lessonStarter: `# Try the example from the lesson
echo "Hello, CyberKhana!"
`,
    challengeStarter: `# Challenge: read the instructions on the left.
# Write your code below:

`,
    blank: '# Write your code here\n',
    printRule: 'Use the `echo` command',
  },
};

/** Marks a code block with its language, as the built-in lessons do. */
const fence = (language: RunnerLanguage, code: string) => `\`\`\`${language}\n${code}\n\`\`\``;

export function starterTemplate(language: RunnerLanguage, type: 'lesson' | 'challenge'): string {
  return type === 'challenge' ? SAMPLES[language].challengeStarter : SAMPLES[language].lessonStarter;
}

export const blankStarter = (language: RunnerLanguage): string => SAMPLES[language].blank;

export function markdownTemplate(language: RunnerLanguage, type: 'lesson' | 'challenge'): string {
  const sample = SAMPLES[language];
  if (type === 'challenge') {
    return `# Challenge: Title

Time to apply what you learned!

---

## Instructions

Write a program that prints **exactly** these lines:

\`\`\`
First expected line
Second expected line
\`\`\`

## Rules

- ${sample.printRule}
- Match the expected output exactly (spelling, spacing, capitalization)

---

When you're ready, click **Submit** to check your answer. If you're stuck, use the **Hint** button below the editor.
`;
  }
  return `# Lesson Title

One sentence that tells the student what they're about to learn and why it matters.

---

## The Concept

Explain the idea in plain language first. Then show it in code:

${fence(language, sample.hello)}

**Output:**
\`\`\`
Hello, CyberKhana!
\`\`\`

---

## Going Deeper

- Key point one
- Key point two
- A common mistake to avoid

${fence(language, sample.bigger)}

---

## Try It

The editor on the right has starter code. Click **Run** to see the output, then change something and run it again.
`;
}
