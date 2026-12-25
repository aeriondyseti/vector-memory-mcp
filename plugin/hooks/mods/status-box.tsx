import type { Elements, RenderElement } from "claude-code";
import type { StatusLine } from "./session-start.ts";

const MARKS = {
  done: { sign: "✓", color: "success" },
  note: { sign: "·", color: "inactive" },
  problem: { sign: "!", color: "warning" },
} as const;

const RULE_WIDTH = 42;
const TITLE = "Vector Memory";

export function statusBox(
  { Box, Text }: Pick<Elements["terminal"], "Box" | "Text">,
  { mark, text, detail }: StatusLine
): RenderElement {
  const { sign, color } = MARKS[mark];
  return (
    <Box flexDirection="column">
      <Text color="cyan">
        {"── "}
        <Text bold>{TITLE}</Text>
        {` ${"─".repeat(RULE_WIDTH - TITLE.length - 4)}`}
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
