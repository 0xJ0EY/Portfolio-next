import { WindowProps } from "@/components/WindowManagement/WindowCompositor";
import styles from './NotesView.module.css';
import { KeyboardEvent, useEffect, useEffectEvent, useRef, useState } from "react";
import { Application } from "../ApplicationManager";
import { Err, Ok, Result, unwrap } from "result";
import { FileSystemTextFile } from "@/apis/FileSystem/FileSystem";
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

export default function NotesApplicationView(props: WindowProps) {
  const { application, args, windowContext } = props;

  const [initialFile] = useState(() => unwrap(getFileSystemTextNodeByPath(application, args)));
  const [content, setContent] = useState(initialFile?.content ?? '');

  const fs = application.apis.fileSystem;
  const { t } = useTranslation('common');

  const textFileRef = useRef<FileSystemTextFile | null>(initialFile);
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

        const textFile = fs.addTextFile(documentsDirectory.value, title, content, true);
        textFileRef.current = textFile;
        updateWindowTitle(textFile);
      }).catch(noop);
  }

  function onSave() {
    const textFile = textFileRef.current;
    if (!textFile) { createOnSave(); return; }

    textFile.content = content;

    if (!fs.exists(textFile)) {
      fs.restoreFile(textFile);
      updateWindowTitle(textFile);
    }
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
    if (!initialFile) { return; }

    const unsubscribe = fs.subscribe(initialFile, () => {
      onFileChange(initialFile);
    });

    onFileChange(initialFile);

    return () => { unsubscribe(); };
  }, [fs, initialFile]);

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
