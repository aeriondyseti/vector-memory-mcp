import type { Elements, RenderElement } from "claude-code";
import type { StatusLine } from "./session-start.ts";

const MARKS = {
  done: { sign: "✓", color: "success" },
  note: { sign: "·", color: "inactive" },
  problem: { sign: "!", color: "warning" },
} as const;

const RULE_WIDTH = 42;
const TITLE = "Vector Memory";
const RULE_BEFORE_TITLE = "── ";
const RULE_AFTER_TITLE = ` ${"─".repeat(RULE_WIDTH)}`.slice(0, RULE_WIDTH - RULE_BEFORE_TITLE.length - TITLE.length);

export function statusBox(
  { Box, Text }: Pick<Elements["terminal"], "Box" | "Text">,
  { mark, text, detail }: StatusLine
): RenderElement {
  const { sign, color } = MARKS[mark];
  return (
    <Box flexDirection="column">
      <Text color="cyan">
        {RULE_BEFORE_TITLE}
        <Text bold>{TITLE}</Text>
        {RULE_AFTER_TITLE}
      </Text>
      <Text>
        {"  "}
        <Text color={color}>{sign}</Text> {text}
      </Text>
      {detail !== null && <Text dimColor>{`    ${detail}`}</Text>}
      <Text color="cyan">{"─".repeat(RULE_WIDTH)}</Text>
    </Box>
  );
}
