import { FileSystem, FileSystemNode } from "@/apis/FileSystem/FileSystem";
import { DoubleQuote, SingleQuote, Slash, Space } from "@/apis/FileSystem/CommandEncoding";
import { getAbsolutePathFromArgs } from "@/programs/Programs";
import type { Shell } from "./Shell";

export const BuiltinCommands = ['clear', 'ps'];

const CharactersToEscape = [Space, Slash, DoubleQuote, SingleQuote, '|', '>'];

export type AutocompleteOption = {
  name: string,
  isDirectory: boolean
};

export type AutocompleteResult = {
  input: string,
  options: AutocompleteOption[]
};

type Token = {
  start: number,
  value: string,
  isCommand: boolean
};

function findCurrentToken(input: string): Token {
  let start = 0;
  let value = '';
  let isCommand = true;
  let segmentHasWord = false;
  let quote: string | null = null;

  function startNewToken(index: number, commandPosition: boolean) {
    if (value.length > 0) { segmentHasWord = true; }
    if (commandPosition) {
      isCommand = true;
      segmentHasWord = false;
    } else {
      isCommand = !segmentHasWord;
    }

    start = index;
    value = '';
  }

  for (let index = 0; index < input.length; index++) {
    const char = input[index];

    if (quote !== null) {
      if (char === quote) { quote = null; } else { value += char; }
      continue;
    }

    switch (char) {
      case Slash: {
        const escapedChar = input[index + 1];
        if (escapedChar !== undefined) { value += escapedChar; }
        index++;
        break;
      }
      case DoubleQuote:
      case SingleQuote: {
        quote = char;
        break;
      }
      case Space: {
        startNewToken(index + 1, false);
        break;
      }
      case '|': {
        startNewToken(index + 1, true);
        break;
      }
      case '>': {
        startNewToken(index + 1, false);
        segmentHasWord = true;
        isCommand = false;
        break;
      }
      default: {
        value += char;
      }
    }
  }

  return { start, value, isCommand };
}

function escape(value: string): string {
  return value
    .split('')
    .map(char => CharactersToEscape.includes(char) ? Slash + char : char)
    .join('');
}

function startsWithIgnoringCase(value: string, prefix: string): boolean {
  return value.toLocaleLowerCase().startsWith(prefix.toLocaleLowerCase());
}

function longestCommonPrefix(values: string[]): string {
  if (values.length === 0) { return ''; }

  let prefix = values[0];

  for (const value of values.slice(1)) {
    let length = 0;

    while (
      length < prefix.length &&
      length < value.length &&
      prefix[length].toLocaleLowerCase() === value[length].toLocaleLowerCase()
    ) {
      length++;
    }

    prefix = prefix.slice(0, length);
  }

  return prefix;
}

function findCommands(prefix: string, fs: FileSystem): AutocompleteOption[] {
  const binaryDirectory = fs.getDirectory('/bin');
  const programs: string[] = [...BuiltinCommands];

  if (binaryDirectory.ok) {
    for (const entry of binaryDirectory.value.children.iterFromHead()) {
      const node = entry.value.node;
      if (node.kind === 'program') { programs.push(node.name); }
    }
  }

  return programs
    .filter(name => startsWithIgnoringCase(name, prefix))
    .sort()
    .map(name => ({ name, isDirectory: false }));
}

function nodeName(node: FileSystemNode): string {
  return node.name + node.filenameExtension;
}

function findPaths(directoryPart: string, prefix: string, shell: Shell, fs: FileSystem): AutocompleteOption[] {
  const directoryPath = directoryPart.length > 0
    ? getAbsolutePathFromArgs(directoryPart, shell, true)
    : shell.getPath();

  const directory = fs.getDirectory(directoryPath);
  if (!directory.ok) { return []; }

  const options: AutocompleteOption[] = [];

  for (const entry of directory.value.children.iterFromHead()) {
    const node = entry.value.node;
    const name = nodeName(node);

    if (!startsWithIgnoringCase(name, prefix)) { continue; }

    options.push({ name, isDirectory: node.kind === 'directory' });
  }

  return options;
}

export function autocomplete(input: string, shell: Shell, fs: FileSystem): AutocompleteResult {
  const token = findCurrentToken(input);
  const unchanged: AutocompleteResult = { input, options: [] };

  const separatorIndex = token.value.lastIndexOf('/');
  const directoryPart = token.isCommand ? '' : token.value.slice(0, separatorIndex + 1);
  const prefix = token.isCommand ? token.value : token.value.slice(separatorIndex + 1);

  const options = token.isCommand
    ? findCommands(prefix, fs)
    : findPaths(directoryPart, prefix, shell, fs);

  if (options.length === 0) { return unchanged; }

  const head = input.slice(0, token.start) + escape(directoryPart);

  if (options.length === 1) {
    const [option] = options;
    const suffix = option.isDirectory ? '/' : Space;

    return { input: head + escape(option.name) + suffix, options: [] };
  }

  const commonPrefix = longestCommonPrefix(options.map(option => option.name));

  if (commonPrefix.length > prefix.length) {
    return { input: head + escape(commonPrefix), options: [] };
  }

  return { input, options };
}
