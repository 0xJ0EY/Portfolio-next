import { WindowProps } from "@/components/WindowManagement/WindowCompositor";
import styles from './NotesView.module.css';
import { KeyboardEvent, useEffect, useEffectEvent, useState } from "react";
import { Application } from "../ApplicationManager";
import { Err, Ok, Result, unwrap } from "result";
import { FileSystemTextFile, FileSystem } from "@/apis/FileSystem/FileSystem";
import { constructPath, generateUniqueNameForDirectory } from "@/apis/FileSystem/util";
import { useTranslation } from "react-i18next";
import { isPrimaryShortcut } from "@/components/util";
import { usePressFeedback } from "@/components/usePressFeedback";

function getFileSystemTextNodeByPath(application: Application, path: string): Result<FileSystemTextFile, Error> {
  const node = application.apis.fileSystem.getNode(path);

  if (!node.ok) { return node; }
  if (node.value.kind !== 'textfile') { return Err(Error("node type is not a textfile")); }

  return Ok(node.value);
}

function saveTextFile(fs: FileSystem, file: FileSystemTextFile, content: string): void {
  file.content = content;
  fs.propagateNodeEvent(file, { kind: 'update' });
}

export default function NotesApplicationView(props: WindowProps) {
  const { application, args, windowContext } = props;

  // Without a file, it is created when the user saves it for the first time
  const [file, setFile] = useState(() => unwrap(getFileSystemTextNodeByPath(application, args)));
  const [content, setContent] = useState(file?.content ?? '');

  const fs = application.apis.fileSystem;
  const { t } = useTranslation('common');

  const [savePressed, showSavePress] = usePressFeedback();

  function createOnSave() {
    const path = '/Users/joey/Documents/';

    const documentsDirectory = fs.getDirectory(path);
    if (!documentsDirectory.ok) { return; }

    const template = t('filesystem.new_file');
    const title = generateUniqueNameForDirectory(documentsDirectory.value, template);

    const noop = () => {};

    application.compositor.prompt(windowContext.id, t('notes.create_file_instructions'), title)
      .then((title) => {
        if (fs.getNode(`${path}${title}.txt`).ok) {
          application.compositor.alert(windowContext.id, t('notes.create_file_duplicated_name')).catch(noop);
          return;
        }

        setFile(fs.addTextFile(documentsDirectory.value, title, content, true));
      }).catch(noop);
  }

  function onSave() {
    if (!file) { createOnSave(); return; }

    // The file could have been deleted while it was still open
    fs.restoreFile(file);
    saveTextFile(fs, file, content);
  }

  function onKeyDown(evt: KeyboardEvent<HTMLTextAreaElement>) {
    if (!isPrimaryShortcut(evt, 's')) { return; }

    evt.preventDefault();
    showSavePress();
    onSave();
  }

  function updateWindowTitle(file: FileSystemTextFile) {
    const window = application.compositor.getById(windowContext.id);
    if (!window) { return; }

    const path = constructPath(file);

    window.title = `${path} - Notes`;

    application.compositor.update(window);
  }

  const onFileChange = useEffectEvent(updateWindowTitle);

  useEffect(() => {
    if (!file) { return; }

    const unsubscribe = fs.subscribe(file, () => {
      onFileChange(file);
    });

    onFileChange(file);

    return () => { unsubscribe(); };
  }, [fs, file]);

  return (
    <>
      <div>
        <button className={['system-button', savePressed ? 'pressed' : ''].join(' ')} onClick={onSave}>Save</button>
      </div>
      <textarea
        onKeyDown={onKeyDown}
        className={['system-text-input', styles['textarea']].join(' ')}
        value={content}
        onChange={(evt) => { setContent(evt.target.value); }}
      />
    </>
  );
}
