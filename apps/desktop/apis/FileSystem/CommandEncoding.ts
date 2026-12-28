export const Slash = '\\';
export const Space = ' ';
export const DoubleQuote = '"';
export const SingleQuote = '\'';

const CharactersToEscape = [Space, Slash, DoubleQuote, SingleQuote, '|', '>'];

// Escapes everything that has a special meaning within a command, so parseCommand() returns it as a single argument
export function escapeArgument(value: string): string {
  return value
    .split('')
    .map(char => CharactersToEscape.includes(char) ? Slash + char : char)
    .join('');
}

// A quoted part only ends at the same type of quote as it started with, so "it's" is a single part
export function findEndOfQuote(command: string, start: number, quote: typeof DoubleQuote | typeof SingleQuote) {
  let index = start + 1;

  loop: while (index < command.length) {
    const char = command[index];
    index++;

    switch (char) {
      case Slash: { index++; continue loop; }
      case quote: { return index; }
    }
  }

  return index;
}

export function parseCommand(command: string): string[] {
  const parts: string[] = [];
  let index = 0;
  let chars: string[] = [];

  loop: while (index < command.length) {
    const char = command[index];

    switch (char) {
      case Slash: {
        const escapedChar = command[index + 1];
        if (escapedChar) { chars.push(escapedChar); }

        index += 2;
        continue loop;
      }
      case Space: {
        if (chars.length > 0) {
          parts.push(chars.join(''));
          chars = [];
        }

        index += 1;
        continue loop;
      }
      case DoubleQuote:
      case SingleQuote: {
        const endOfQuote = findEndOfQuote(command, index, char);

        // Only get the content between the quotes
        // If nothing is in the chars buffer yet, handle it as an escaped command
        const sliceStart = chars.length === 0 ? index + 1 : index;
        const sliceEnd = chars.length === 0 ? endOfQuote - 1 : endOfQuote;

        const content = command.slice(sliceStart, sliceEnd);

        for (const char of content) {
          chars.push(char);
        }

        index = endOfQuote;

        continue loop;
      }
    }

    chars.push(char);
    index++;
  }

  if (chars.length > 0) {
    parts.push(chars.join(''));
  }

  return parts;
}
