import { WindowProps } from "@/components/WindowManagement/WindowCompositor";
import { ClipboardEvent, DragEvent, KeyboardEvent, MouseEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import styles from './EditTextView.module.css';
import { FileSystemDocument, getAbsolutePath } from "@/apis/FileSystem/FileSystem";
import { constructPath, generateUniqueNameForDirectory } from "@/apis/FileSystem/util";
import { DocumentExtension, DocumentMedia, createMediaFigure, isDocumentMedia, isSafeLink, renderDocument, resolveDocumentMedia, sanitizeDocument } from "@/apis/FileSystem/Document";
import { FileSystemItemDragDrop, FileSystemItemDragEvent } from "@/apis/DragAndDrop/DragAndDrop";
import { HomeDirectory } from "@/applications/Terminal/Shell";

type BlockFormat = 'p' | 'h1' | 'h2' | 'h3';

type ToolbarState = {
  block: string,
  bold: boolean,
  italic: boolean,
  underline: boolean,
  unorderedList: boolean,
  orderedList: boolean
};

const EmptyToolbarState: ToolbarState = {
  block: 'p',
  bold: false,
  italic: false,
  underline: false,
  unorderedList: false,
  orderedList: false
};

const EmptyDocument = '<p><br></p>';
const SplittableBlocks = ['p', 'h1', 'h2', 'h3'];
const BlockCommands = ['formatBlock', 'insertUnorderedList', 'insertOrderedList'];
const ModifierKeys = ['Shift', 'Meta', 'Control', 'Alt'];
const SelectedFigureAttribute = 'data-selected';

function isBlank(node: Node): boolean {
  if (node instanceof Element && node.querySelector('img, video')) { return false; }
  return (node.textContent ?? '').trim().length === 0;
}

function emptyParagraph(): HTMLElement {
  const paragraph = document.createElement('p');
  paragraph.appendChild(document.createElement('br'));

  return paragraph;
}

function rangeFromPoint(x: number, y: number): Range | null {
  if (typeof document.caretPositionFromPoint === 'function') {
    const position = document.caretPositionFromPoint(x, y);
    if (!position) { return null; }

    const range = document.createRange();
    range.setStart(position.offsetNode, position.offset);
    range.collapse(true);

    return range;
  }

  if (typeof document.caretRangeFromPoint === 'function') {
    return document.caretRangeFromPoint(x, y);
  }

  return null;
}

function rangeFromPointWithin(container: HTMLElement, x: number, y: number): Range | null {
  const covering: HTMLElement[] = [];

  for (const element of document.elementsFromPoint(x, y)) {
    if (container.contains(element)) { break; }
    if (element instanceof HTMLElement && !element.contains(container)) { covering.push(element); }
  }

  const visibility = covering.map(element => element.style.visibility);
  covering.forEach(element => { element.style.visibility = 'hidden'; });

  const range = rangeFromPoint(x, y);

  covering.forEach((element, index) => { element.style.visibility = visibility[index]; });

  return range && container.contains(range.startContainer) ? range : null;
}

function ToolbarButton(props: { label: string, title: string, onPress: () => void, active?: boolean, className?: string }) {
  const classNames = ['system-button', styles['toolbar-button'], props.active ? styles.active : '', props.className ?? ''];

  return (
    <button
      type="button"
      title={props.title}
      aria-label={props.title}
      aria-pressed={props.active}
      className={classNames.join(' ')}
      onMouseDown={(evt) => evt.preventDefault()}
      onClick={props.onPress}
    >
      {props.label}
    </button>
  );
}

export default function EditTextView(props: WindowProps) {
  const { application, args, windowContext } = props;
  const fs = application.apis.fileSystem;
  const { t } = useTranslation('common');

  const editorRef = useRef<HTMLDivElement>(null);
  const documentRef = useRef<FileSystemDocument | null>(null);
  const unsubscribeRef = useRef<(() => void) | null>(null);
  const selectedFigureRef = useRef<HTMLElement | null>(null);

  const [toolbar, setToolbar] = useState<ToolbarState>(EmptyToolbarState);

  const noop = () => {};

  function alert(message: string): void {
    application.compositor.alert(windowContext.id, message).catch(noop);
  }

  function prompt(message: string, defaultValue: string): Promise<string> {
    return application.compositor.prompt(windowContext.id, message, defaultValue);
  }

  function editorRange(): Range | null {
    const editor = editorRef.current;
    const selection = window.getSelection();

    if (!editor || !selection || selection.rangeCount === 0) { return null; }

    const range = selection.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) { return null; }

    return range.cloneRange();
  }

  function editingHost(node: Node | null): HTMLElement | null {
    const editor = editorRef.current;
    const element = node instanceof Element ? node : node?.parentElement;
    const host = element?.closest<HTMLElement>('[contenteditable="true"]');

    return host && editor?.contains(host) ? host : editor;
  }

  function restoreRange(range: Range | null): void {
    const host = editingHost(range?.startContainer ?? null);
    if (!host) { return; }

    host.focus();

    if (!range) { return; }

    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }

  function updateToolbar(): void {
    if (!editorRange()) { return; }

    setToolbar({
      block: document.queryCommandValue('formatBlock').toLowerCase(),
      bold: document.queryCommandState('bold'),
      italic: document.queryCommandState('italic'),
      underline: document.queryCommandState('underline'),
      unorderedList: document.queryCommandState('insertUnorderedList'),
      orderedList: document.queryCommandState('insertOrderedList'),
    });
  }

  function execute(command: string, value?: string): void {
    if (BlockCommands.includes(command) && captionAtSelection()) { return; }

    restoreRange(editorRange());
    document.execCommand(command, false, value);
    updateToolbar();
  }

  function formatBlock(block: BlockFormat): void {
    execute('formatBlock', `<${block}>`);
  }

  function updateWindowTitle(): void {
    const window = application.compositor.getById(windowContext.id);
    if (!window) { return; }

    const node = documentRef.current;
    window.title = node ? `${constructPath(node)} - EditText` : 'EditText';

    application.compositor.update(window);
  }

  function trackDocument(node: FileSystemDocument | null): void {
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;

    documentRef.current = node;

    if (node) {
      unsubscribeRef.current = fs.subscribe(node, () => { updateWindowTitle(); });
    }

    updateWindowTitle();
  }

  function loadDocument(node: FileSystemDocument | null): void {
    const editor = editorRef.current;
    if (!editor) { return; }

    const content = node ? renderDocument(node.content, fs, 'edit', { captionPlaceholder: t('edit_text.caption_placeholder') }) : '';
    editor.innerHTML = content.trim().length > 0 ? content : EmptyDocument;

    trackDocument(node);
  }

  function currentDirectory(): string {
    const node = documentRef.current;
    return node ? constructPath(node.parent) : HomeDirectory;
  }

  function expandPath(input: string): string {
    if (input.startsWith('~')) { return getAbsolutePath(HomeDirectory + input.slice(1)); }
    if (input.startsWith('/')) { return getAbsolutePath(input); }

    return getAbsolutePath(currentDirectory() + input);
  }

  function topLevelBlock(node: Node | null): Element | null {
    const editor = editorRef.current;
    if (!editor || !node || !editor.contains(node) || node === editor) { return null; }

    let current: Node = node;
    while (current.parentNode && current.parentNode !== editor) { current = current.parentNode; }

    return current instanceof Element ? current : null;
  }

  function placeCaretAtStart(element: Element): void {
    const range = document.createRange();
    range.selectNodeContents(element);
    range.collapse(true);

    restoreRange(range);
  }

  function insertMedia(media: DocumentMedia[], range: Range | null): void {
    const editor = editorRef.current;
    if (!editor) { return; }

    const figures = media.map(node => createMediaFigure(node, constructPath(node), t('edit_text.caption_placeholder')));
    const lastFigure = figures[figures.length - 1];
    if (!lastFigure) { return; }

    const block = topLevelBlock(range?.startContainer ?? null);

    if (!range || !block) {
      editor.append(...figures);
    } else if (SplittableBlocks.includes(block.tagName.toLowerCase())) {
      if (!range.collapsed) { range.deleteContents(); }

      const tail = document.createRange();
      tail.setStart(range.startContainer, range.startOffset);
      tail.setEnd(block, block.childNodes.length);

      const rest = document.createElement(block.tagName.toLowerCase());
      rest.appendChild(tail.extractContents());

      const leadingText = rest.firstChild;
      if (leadingText?.nodeType === Node.TEXT_NODE) { leadingText.textContent = (leadingText.textContent ?? '').replace(/^\s+/, ''); }

      block.after(...figures);

      if (!isBlank(rest)) { lastFigure.after(rest); }
      if (isBlank(block)) { block.remove(); }
    } else {
      block.after(...figures);
    }

    if (!lastFigure.nextElementSibling) { lastFigure.after(emptyParagraph()); }

    const caption = lastFigure.querySelector('figcaption');
    if (caption) { placeCaretAtStart(caption); }
  }

  function captionAtSelection(): HTMLElement | null {
    const range = editorRange();
    if (!range) { return null; }

    const container = range.startContainer;
    const element = container instanceof Element ? container : container.parentElement;

    return element?.closest('figcaption') ?? null;
  }

  function selectFigure(figure: HTMLElement | null): void {
    selectedFigureRef.current?.removeAttribute(SelectedFigureAttribute);
    selectedFigureRef.current = figure;
    figure?.setAttribute(SelectedFigureAttribute, '');
  }

  function removeSelectedFigure(): void {
    const editor = editorRef.current;
    const figure = selectedFigureRef.current;
    if (!editor || !figure) { return; }

    const target = figure.nextElementSibling ?? figure.previousElementSibling;

    selectFigure(null);
    figure.remove();

    if (target) {
      placeCaretAtStart(target);
      return;
    }

    const paragraph = emptyParagraph();
    editor.appendChild(paragraph);
    placeCaretAtStart(paragraph);
  }

  function adjacentFigure(direction: 'previous' | 'next'): HTMLElement | null {
    const range = editorRange();
    if (!range || !range.collapsed) { return null; }

    const block = topLevelBlock(range.startContainer);
    if (!block) { return null; }

    const sibling = direction === 'previous' ? block.previousElementSibling : block.nextElementSibling;
    if (!(sibling instanceof HTMLElement) || sibling.tagName.toLowerCase() !== 'figure') { return null; }

    const probe = document.createRange();

    if (direction === 'previous') {
      probe.setStart(block, 0);
      probe.setEnd(range.startContainer, range.startOffset);
    } else {
      probe.setStart(range.startContainer, range.startOffset);
      probe.setEnd(block, block.childNodes.length);
    }

    return probe.toString().length === 0 ? sibling : null;
  }

  function onMouseDown(evt: MouseEvent<HTMLDivElement>): void {
    const target = evt.target instanceof Element ? evt.target : null;
    const figure = target?.closest<HTMLElement>('figure') ?? null;

    selectFigure(figure && !target?.closest('figcaption') ? figure : null);
  }

  function onKeyDown(evt: KeyboardEvent<HTMLDivElement>): void {
    const isDeletion = evt.key === 'Backspace' || evt.key === 'Delete';

    if (selectedFigureRef.current) {
      if (isDeletion) {
        evt.preventDefault();
        removeSelectedFigure();
        return;
      }

      if (!ModifierKeys.includes(evt.key)) { selectFigure(null); }
    }

    const caption = captionAtSelection();
    const figure = caption?.closest<HTMLElement>('figure');

    if (!caption || !figure) {
      const adjacent = isDeletion ? adjacentFigure(evt.key === 'Backspace' ? 'previous' : 'next') : null;

      if (adjacent) {
        evt.preventDefault();
        selectFigure(adjacent);
      }

      return;
    }

    if (evt.key === 'Enter') {
      evt.preventDefault();

      let next = figure.nextElementSibling;

      if (!next || next.tagName.toLowerCase() !== 'p' || !isBlank(next)) {
        next = emptyParagraph();
        figure.after(next);
      }

      placeCaretAtStart(next);
      return;
    }

    if (evt.key === 'Backspace' && (caption.textContent ?? '').length === 0) {
      evt.preventDefault();
      selectFigure(figure);
    }
  }

  function createDocument(content: string): void {
    const path = `${HomeDirectory}Documents/`;

    const documentsDirectory = fs.getDirectory(path);
    if (!documentsDirectory.ok) { return; }

    const template = t('filesystem.new_file');
    const name = generateUniqueNameForDirectory(documentsDirectory.value, template);

    prompt(t('edit_text.create_file_instructions'), name)
      .then((name) => {
        if (fs.getNode(`${path}${name}${DocumentExtension}`).ok) {
          alert(t('edit_text.create_file_duplicated_name'));
          return;
        }

        trackDocument(fs.addDocument(documentsDirectory.value, name, content, true));
      }).catch(noop);
  }

  function onSave(): void {
    const editor = editorRef.current;
    if (!editor) { return; }

    const content = sanitizeDocument(editor.innerHTML);
    const node = documentRef.current;

    if (!node) {
      createDocument(content);
      return;
    }

    node.content = content;
    fs.propagateNodeEvent(node, { kind: 'update' });
  }

  function onLink(): void {
    const range = editorRange();

    if (!range || range.collapsed) {
      alert(t('edit_text.select_text_for_link'));
      return;
    }

    const container = range.startContainer;
    const element = container instanceof Element ? container : container.parentElement;
    const currentHref = element?.closest('a')?.getAttribute('href') ?? 'https://';

    prompt(t('edit_text.link_instructions'), currentHref)
      .then((href) => {
        restoreRange(range);

        const url = href.trim();

        if (url.length === 0) {
          execute('unlink');
          return;
        }

        if (!isSafeLink(url)) {
          alert(t('edit_text.invalid_link'));
          return;
        }

        execute('createLink', url);
      }).catch(() => { restoreRange(range); });
  }

  function onInsertFile(): void {
    const range = editorRange();

    prompt(t('edit_text.insert_file_instructions'), currentDirectory())
      .then((input) => {
        const media = resolveDocumentMedia(fs, expandPath(input.trim()));

        if (!media) {
          alert(t('edit_text.invalid_file'));
          return;
        }

        insertMedia([media], range);
      }).catch(noop);
  }

  function onFileDrop(evt: FileSystemItemDragEvent): void {
    const editor = editorRef.current;
    if (!editor) { return; }

    const nodes = evt.detail.nodes;
    const media = nodes.map(node => node.item).filter(isDocumentMedia);

    if (media.length === 0) {
      alert(t('edit_text.invalid_file'));
      return;
    }

    const [first] = nodes;
    const bounds = editor.getBoundingClientRect();

    const x = first.position.x + first.offset.x + bounds.left;
    const y = first.position.y + first.offset.y + bounds.top;

    insertMedia(media, rangeFromPointWithin(editor, x, y));
  }

  function onPaste(evt: ClipboardEvent<HTMLDivElement>): void {
    evt.preventDefault();

    const text = evt.clipboardData.getData('text/plain');
    document.execCommand('insertText', false, text);
  }

  function onNativeDrag(evt: DragEvent<HTMLDivElement>): void {
    evt.preventDefault();
  }

  useEffect(() => {
    document.execCommand('defaultParagraphSeparator', false, 'p');

    const result = args ? fs.getDocument(args) : null;
    loadDocument(result?.ok ? result.value : null);

    const editor = editorRef.current;
    const dropListener = onFileDrop as EventListener;

    editor?.addEventListener(FileSystemItemDragDrop, dropListener);
    document.addEventListener('selectionchange', updateToolbar);

    return () => {
      editor?.removeEventListener(FileSystemItemDragDrop, dropListener);
      document.removeEventListener('selectionchange', updateToolbar);
      unsubscribeRef.current?.();
    };
  }, []);

  return (
    <div className={styles.container}>
      <div className={styles.toolbar}>
        <ToolbarButton label={t('edit_text.save')} title={t('edit_text.save')} onPress={onSave} />

        <span className={styles.separator} />

        <ToolbarButton label="P" title={t('edit_text.paragraph')} active={toolbar.block === 'p'} onPress={() => formatBlock('p')} />
        <ToolbarButton label="H1" title={t('edit_text.heading', { level: 1 })} active={toolbar.block === 'h1'} onPress={() => formatBlock('h1')} />
        <ToolbarButton label="H2" title={t('edit_text.heading', { level: 2 })} active={toolbar.block === 'h2'} onPress={() => formatBlock('h2')} />
        <ToolbarButton label="H3" title={t('edit_text.heading', { level: 3 })} active={toolbar.block === 'h3'} onPress={() => formatBlock('h3')} />

        <span className={styles.separator} />

        <ToolbarButton label="B" title={t('edit_text.bold')} active={toolbar.bold} className={styles.bold} onPress={() => execute('bold')} />
        <ToolbarButton label="I" title={t('edit_text.italic')} active={toolbar.italic} className={styles.italic} onPress={() => execute('italic')} />
        <ToolbarButton label="U" title={t('edit_text.underline')} active={toolbar.underline} className={styles.underline} onPress={() => execute('underline')} />

        <span className={styles.separator} />

        <ToolbarButton label="•" title={t('edit_text.bullet_list')} active={toolbar.unorderedList} onPress={() => execute('insertUnorderedList')} />
        <ToolbarButton label="1." title={t('edit_text.numbered_list')} active={toolbar.orderedList} onPress={() => execute('insertOrderedList')} />

        <span className={styles.separator} />

        <ToolbarButton label={t('edit_text.link')} title={t('edit_text.link')} onPress={onLink} />
        <ToolbarButton label={t('edit_text.insert_file')} title={t('edit_text.insert_file')} onPress={onInsertFile} />
      </div>

      <div className={['content', styles['editor-container']].join(' ')}>
        <div
          ref={editorRef}
          className={['document-content', styles.editor].join(' ')}
          contentEditable
          suppressContentEditableWarning
          spellCheck
          data-drop-point
          onPaste={onPaste}
          onKeyDown={onKeyDown}
          onMouseDown={onMouseDown}
          onDragOver={onNativeDrag}
          onDrop={onNativeDrag}
        />
      </div>
    </div>
  );
}
