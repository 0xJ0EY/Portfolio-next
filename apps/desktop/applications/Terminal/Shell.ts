import { SystemAPIs } from "@/components/OperatingSystem";
import { BaseApplicationManager } from "../ApplicationManager";
import { TerminalConnector } from "./TerminalApplicationView";
import ansiColors from "ansi-colors";
import { DoubleQuote, escapeArgument, findEndOfQuote, parseCommand, SingleQuote, Slash } from "@/apis/FileSystem/CommandEncoding";
import { getAbsolutePathFromArgs, getFileNameParts } from "@/programs/Programs";
import { Err, Ok, Result } from "result";
import { FileSystem, NodeEventType } from "@/apis/FileSystem/FileSystem";
import { constructPath, isUniqueFile, pathLastEntry, pathPop } from "@/apis/FileSystem/util";
import { stripAnsi } from "./TerminalManager";
import { DocumentExtension, plainTextToDocument } from "@/apis/FileSystem/Document";
import { AutocompleteResult, autocomplete } from "./Autocomplete";
import { Action } from "@/components/util";

export const HomeDirectory = '/Users/joey/';

type CommandOutput = { type: 'stdout' } | { type: 'pipe' } | { type: 'output_redirection', filename: string, append: boolean };

type Command = {
  slice: string,
  output: CommandOutput
};

function parseRedirection(fullCommand: string): Command[] {
  let index = 0;
  let last = 0;

  function getFileName(slice: string): string {
    return parseCommand(slice)[0] ?? '';
  }

  function getNextSlice(): Command | null {
    // Output functions, set last to the current index and transform the result
    function stdout(slice: string): Command {
      last = index;
      return { slice, output: { type: 'stdout' } };
    }

    function pipe(slice: string): Command {
      last = index;
      return { slice, output: { type: 'pipe' } };
    }

    function outputRedirection(slice: string, filename: string, append: boolean): Command {
      last = index;
      return { slice, output: { type: 'output_redirection', filename, append } };
    }

    if (last === fullCommand.length) { return null; }

    let isPipe = false;
    let isOutputRedirection = false;

    while (index < fullCommand.length) {
      const char = fullCommand[index];

      // Escaped and quoted symbols are part of an argument, the quote might not be closed so stay within the command
      if (char === Slash) {
        index = Math.min(index + 2, fullCommand.length);
        continue;
      }

      if (char === DoubleQuote || char === SingleQuote) {
        index = Math.min(findEndOfQuote(fullCommand, index, char), fullCommand.length);
        continue;
      }

      isPipe = char === '|';
      isOutputRedirection = char === '>';

      index++;

      if (isPipe || isOutputRedirection) { break; }
    }

    // Don't include the symbol itself
    const end = isPipe || isOutputRedirection ? index - 1 : index;
    const slice = fullCommand.slice(last, end).trim();

    if (isPipe) {
      last = index;

      return pipe(slice);
    }

    if (isOutputRedirection) {
      const append = fullCommand[index] === '>';
      if (append) { index++; }

      last = index;
      const nextCommand = getNextSlice();

      if (nextCommand === null) {
        // If we do not have a valid file, just handle it as a stdout
        return stdout(slice);
      }

      const filename = getFileName(nextCommand.slice);
      return outputRedirection(slice, filename, append);
    }

    return stdout(slice);
  }

  const slices: Command[] = [];
  let slice: Command | null = null;

  while (slice = getNextSlice()) {
    slices.push(slice);
  }

  return slices;
}

export class Shell {
  private promptString = `${ansiColors.white("{hostname}")} ${ansiColors.magentaBright("::")} ${ansiColors.greenBright("{path}")} ${ansiColors.blueBright("%")} `;

  private hostname: string = "j-os";
  private path: string = HomeDirectory;
  private relativePath: string = '~';

  private unsubscribeFromDirectory: Action<void> | null = null;

  constructor(
    private terminal: TerminalConnector,
    private applicationManager: BaseApplicationManager,
    private apis: SystemAPIs
  ) {
    this.changeDirectory(HomeDirectory);
  }

  public dispose(): void {
    this.unsubscribeFromDirectory?.();
    this.unsubscribeFromDirectory = null;
  }

  public getTerminal(): TerminalConnector {
    return this.terminal;
  }

  public getPath(): string {
    return this.path;
  }

  public getHostname(): string {
    return this.hostname;
  }

  public getRelativePath(): string {
    return this.relativePath;
  }

  public getPromptString(): string {
    return this.promptString
      .replace("{hostname}", this.hostname)
      .replace('{path}', this.getRelativePath());
  }

  private buildRelativePath(path: string): string {
    const TopItems = 3;

    const pathItems = path.split('/').filter(x => x.length > 0);
    if (pathItems.length === 0) { return "/"; }

    const topItems = pathItems.slice(-TopItems);

    const isHomeDirectory = pathItems.length >= 2 && pathItems[0] === "Users" && pathItems[1] === "joey";
    const pathItemsDelta = pathItems.length - topItems.length;

    if (isHomeDirectory && pathItemsDelta <= 1) {
      const itemsToRemove = 2 - pathItemsDelta;

      for (let i = 0; i < itemsToRemove; i++) { topItems.shift(); }

      topItems.unshift("~");
    }

    if (isHomeDirectory) {
      if (topItems.length === 1) { return '~'; }

      return `${topItems.join('/')}/`;
    }
    return `/${topItems.join('/')}/`;

  }

  public changeDirectory(path: string): void {
    this.path = path;
    this.relativePath = this.buildRelativePath(path);

    this.unsubscribeFromDirectory?.();
    this.unsubscribeFromDirectory = null;

    const fs = this.apis.fileSystem;
    const directory = fs.getDirectory(path);
    if (!directory.ok) { return; }

    this.unsubscribeFromDirectory = fs.subscribe(directory.value, (event) => this.onDirectoryEvent(event));
  }

  // The current directory can be deleted or renamed by something else, e.g. the Finder or another terminal
  private onDirectoryEvent(event: NodeEventType): void {
    switch (event.kind) {
      case 'delete': this.changeDirectory(constructPath(event.parent)); break;
      case 'rename': this.changeDirectory(event.path); break;
      default: return;
    }

    this.terminal.refreshPrompt();
  }

  public changeHostname(hostname: string): void {
    this.hostname = hostname;
  }

  public autocomplete(input: string): AutocompleteResult {
    return autocomplete(input, this, this.apis.fileSystem);
  }

  public openNewProcess(path: string): void {
    this.applicationManager.open(escapeArgument(path));
  }

  public process(command: string): void {
    const fs = this.apis.fileSystem;

    function handleCommand(applicationName: string, shell: Shell, args: string[], apis: SystemAPIs): void {

      // Get a program from the /bin directory
      const binaryDirResult = apis.fileSystem.getDirectory('/bin');
      if (!binaryDirResult.ok) { return; }

      const binaryDir = binaryDirResult.value;

      for (const program of binaryDir.children.iterFromHead()) {
        const fileSystemNode = program.value.node;

        if (fileSystemNode.kind !== 'program') { continue; }
        if (fileSystemNode.name !== applicationName) { continue; }

        fileSystemNode.program(shell, args, apis);

        return;
      }

      shell.getTerminal().writeResponse(`jsh: command not found: ${applicationName}`);
    }

    function createNewOutputFile(fs: FileSystem, path: string, lines: string[]): Result<null, string> {
      const rootPath = pathPop(path);
      const fileName = pathLastEntry(path);

      if (!fileName) { return Err('output redirection: Invalid file name'); }

      const rootDirectoryResult = fs.getDirectory(rootPath);
      if (!rootDirectoryResult.ok) { return Err(`output redirection: ${rootPath}: No such file or directory`);  }

      const root = rootDirectoryResult.value;

      if (!root.editableContent) {
        return Err(`output redirection: ${path}: Read-only file system`);
      }

      if (!isUniqueFile(root, fileName)) {
        return Err(`output redirection: ${fileName}: File exists`);
      }

      const { base, extension } = getFileNameParts(fileName);

      if (extension === DocumentExtension) {
        fs.addDocument(root, base, plainTextToDocument(lines), true);
      } else {
        fs.addTextFile(root, base, lines.join('\r\n'), true, extension);
      }

      return Ok(null);
    }

    function writeToExistingOutputFile(fs: FileSystem, path: string, lines: string[], append: boolean): Result<null, string> {
      const nodeResult = fs.getNode(path);
      if (!nodeResult.ok) { return Err('output redirection: Invalid file to write content to'); }

      const node = nodeResult.value;

      if (node.kind !== 'textfile' && node.kind !== 'document') {
        return Err('output redirection: Invalid file or directory it needs to be a text file');
      }

      if (!node.editable) { return Err(`output redirection: ${path}: Permission denied`); }

      if (node.kind === 'document') {
        const content = plainTextToDocument(lines);
        node.content = append ? node.content + content : content;
      } else {
        const content = lines.join('\r\n');
        // Start on a new line, so the output doesn't end up behind the existing content
        const separator = node.content.length > 0 && !node.content.endsWith('\n') ? '\r\n' : '';
        node.content = append ? node.content + separator + content : content;
      }

      fs.propagateNodeEvent(node, { kind: 'update' });

      return Ok(null);
    }

    function writeOutputToFile(shell: Shell, fileName: string, output: string[], fs: FileSystem, append: boolean): Result<null, string> {
      const path = getAbsolutePathFromArgs(fileName, shell);
      const nodeResult = fs.getNode(path);

      const lines = output.flatMap(line => stripAnsi(line).split('\n'));

      if (!nodeResult.ok) {
        return createNewOutputFile(fs, path, lines);
      }
      return writeToExistingOutputFile(fs, path, lines, append);
    }

    const redirection = parseRedirection(command);

    for (const [index, part] of redirection.entries()) {
      const previous = index > 0 ? redirection[index - 1] : null;
      const previousWasPipe = previous ? previous.output.type === 'pipe' : false;

      const args = parseCommand(part.slice);

      const type = part.output.type;
      const applicationName = args[0]?.toLocaleLowerCase() ?? null;

      if (applicationName === null) { return; }

      if (previousWasPipe) {
        const previousStdout = this.terminal.getResponseLines().join('\r\n');
        if (previousStdout.length > 0) { args.push(previousStdout); }
      }

      switch (type) {
        case "pipe":
        case "output_redirection": {
          this.terminal.disableOutput();
          break;
        }
        case "stdout": {
          this.terminal.enableOutput();
          break;
        }
      }

      this.terminal.resetResponseLines();

      switch (applicationName) {
        case 'clear': {
          this.terminal.clear();
          break;
        }
        case 'ps': {
          const title = args.slice(1).join(' ');

          if (title.length === 0) {
            this.terminal.writeResponseLines([
              'jsh: ps requires a value to be set',
              'possible variables: {hostname}, {path}'
            ]);
          } else {
            this.promptString = title + ' ';
          }

          break;
        }
        default: {
          handleCommand(applicationName, this, args, this.apis);
        }
      }

      if (part.output.type === 'output_redirection') {
        const outputFile = getAbsolutePathFromArgs(part.output.filename, this);
        const result = writeOutputToFile(this, outputFile, this.terminal.getResponseLines(), fs, part.output.append);

        if (!result.ok) {
          this.terminal.enableOutput();
          this.getTerminal().writeResponse(result.value);
        }
      }
    }
  }
}
