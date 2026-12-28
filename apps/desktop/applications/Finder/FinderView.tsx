import { WindowProps } from "@/components/WindowManagement/WindowCompositor";
import React, { useState, useEffect, useEffectEvent } from "react";
import FolderView from "@/components/Folder/FolderView";
import { FileSystemDirectory, FileSystemNode } from "@/apis/FileSystem/FileSystem";
import styles from './FinderView.module.css';
import { Application } from "../ApplicationManager";
import { Err, Ok, Result, unwrap } from "result";
import { constructPath, generateUniqueNameForDirectory } from "@/apis/FileSystem/util";
import { useTranslation } from "react-i18next";
import { useNeedsMobileView } from "@/components/util";

function getFileSystemDirectoryByPath(application: Application, path: string): Result<FileSystemDirectory, Error> {
  if (!path.endsWith('/')) { path += '/'; }

  const node = application.apis.fileSystem.getNode(path);

  if (!node.ok) { return node; }
  if (node.value.kind !== 'directory') { return Err(Error("node type is not a directory")); }

  return Ok(node.value);
}

function buildPathNodesFromDirectoryEntry(node: FileSystemNode): FileSystemDirectory[] {
  let current: FileSystemDirectory | null = node.kind === 'directory' ? node : node.parent;
  const items: FileSystemDirectory[] = [];

  while (current) {
    items.push(current);

    current = current.parent;
  }

  // Reverse the entries
  for (let i = 0; i < Math.floor(items.length / 2); i++) {
    const target = (items.length - 1) - i;
    const swapValue = items[target];

    items[target] = items[i];
    items[i] = swapValue;
  }

  return items;
}

function isDirectoryEditable(directory: FileSystemDirectory): boolean {
  return directory.editable || directory.editableContent;
}

type FinderHistory = {
  directories: FileSystemDirectory[],
  index: number
};

export default function FinderView(props: WindowProps) {
  const { application, args, windowContext } = props;
  const [initialDirectory] = useState(() => unwrap(getFileSystemDirectoryByPath(application, args)));

  const [path, setPath] = useState(() => initialDirectory ? constructPath(initialDirectory) : args);
  const [canEdit, setCanEdit] = useState(() => initialDirectory ? isDirectoryEditable(initialDirectory) : false);
  const [pathNodes, setPathNodes] = useState(() => initialDirectory ? buildPathNodesFromDirectoryEntry(initialDirectory) : []);

  const needsMobileView = useNeedsMobileView(application.apis.screen);

  const { t } = useTranslation('common');
  const fs = application.apis.fileSystem;

  const [history, setHistory] = useState<FinderHistory>(() => ({
    directories: initialDirectory ? [initialDirectory] : [],
    index: initialDirectory ? 0 : -1
  }));

  // Skips the directories that have been deleted, or wouldn't change anything as we're already there
  function findIndexInHistory(step: 1 | -1): number | null {
    for (let i = history.index + step; i >= 0 && i < history.directories.length; i += step) {
      const directory = history.directories[i];

      if (fs.exists(directory) && constructPath(directory) !== path) { return i; }
    }

    return null;
  }

  function recordHistory(directory: FileSystemDirectory) {
    // Everything after the current directory is dropped, just like the history of a browser
    setHistory(({ directories, index }) => ({
      directories: [...directories.slice(0, index + 1), directory],
      index: index + 1
    }));
  }

  function moveInHistory(step: 1 | -1) {
    const index = findIndexInHistory(step);
    if (index === null) { return; }

    setHistory({ ...history, index });
    changeDirectory(history.directories[index]);
  }

  function createDirectory() {
    if (!canEdit) { return; }

    const dir = fs.getDirectory(path);
    if (!dir.ok) { return; }

    const template = t('filesystem.new_directory');
    const name = generateUniqueNameForDirectory(dir.value, template);

    const noop = () => {};

    application.compositor.prompt(windowContext.id, t('finder.create_directory_instructions'), name)
      .then((name) => {
        if (fs.getDirectory(`${path}${name}`).ok) {
          application.compositor.alert(windowContext.id, t('finder.create_directory_duplicated_name')).catch(noop);
          return;
        }

        fs.addDirectory(dir.value, name, true, true);
        fs.propagateNodeEvent(dir.value, { kind: 'update' });
      }).catch(noop);
  }

  function createTextFile() {
    if (!canEdit) { return; }

    const dir = fs.getDirectory(path);
    if (!dir.ok) { return; }

    const template = t('filesystem.new_file');
    const name = generateUniqueNameForDirectory(dir.value, template);

    const noop = () => {};

    application.compositor.prompt(windowContext.id, t('finder.create_text_file_instructions'), name)
      .then((name) => {
        if (fs.getNode(`${path}${name}.txt`).ok) {
          application.compositor.alert(windowContext.id, t('finder.create_text_file_duplicated_name')).catch(noop);
          return;
        }

        fs.addTextFile(dir.value, name, "", true);
        fs.propagateNodeEvent(dir.value, { kind: 'update' });
      }).catch(noop);
  }

  function updateWindowTitle(path: string) {
    const window = application.compositor.getById(windowContext.id);
    if (!window) { return; }

    window.title = `${path} - File Manager`;

    application.compositor.update(window);
  }

  function changeDirectory(directory: FileSystemDirectory) {
    setPathNodes(buildPathNodesFromDirectoryEntry(directory));
    const path = constructPath(directory);

    setCanEdit(isDirectoryEditable(directory));

    updateWindowTitle(path);
    setPath(path);
  }

  // A directory is relocated when it is renamed, moved or deleted, so the user didn't navigate to it
  function onFileOpen(file: FileSystemNode, isRelocated: boolean) {
    if (file.kind === 'directory') {
      changeDirectory(file);

      if (!isRelocated) { recordHistory(file); }
    } else {
      const path = constructPath(file);
      application.on({ kind: 'finder-open-file-event', path }, windowContext);
    }
  }

  const onOpenInitialDirectory = useEffectEvent(updateWindowTitle);

  useEffect(() => {
    if (initialDirectory) { onOpenInitialDirectory(constructPath(initialDirectory)); }
  }, [initialDirectory]);

  function onClickBreadcrumb(directory: FileSystemDirectory, index: number) {
    if (index === pathNodes.length - 1) { return; }

    changeDirectory(directory);
    recordHistory(directory);
  }

  function onClickLocation(path: string) {
    const directory = getFileSystemDirectoryByPath(application, path);
    if (directory.ok) {
      changeDirectory(directory.value);
      recordHistory(directory.value);
    }
  }

  const mobileClass = needsMobileView ? styles['mobile'] : '';

  const locations = pathNodes.map((val, index) => <React.Fragment key={index}><button className={['system-button', styles.breadcrumb].join(' ')} onClick={() => onClickBreadcrumb(val, index)}>{val.name}</button></React.Fragment>);

  return (
    <div className={styles.container}>
      <div className={styles.content}>
        <div className={styles.locations}>
          <div className={styles.header}>
            <button className={["system-button spritesheet-btn", styles['header-left']].join(' ')} disabled={findIndexInHistory(-1) === null} onClick={() => moveInHistory(-1)}><div className={['spritesheet-btn-icon', styles['icon-prev']].join(' ')}></div></button>
            <button className={["system-button spritesheet-btn", styles['header-left']].join(' ')} disabled={findIndexInHistory(1) === null} onClick={() => moveInHistory(1)}><div className={['spritesheet-btn-icon', styles['icon-next']].join(' ')}></div></button>
            <button className={["system-button spritesheet-btn", styles['header-right']].join(' ')} disabled={!canEdit} onClick={() => createDirectory()}><div className={['spritesheet-btn-icon', styles['icon-create-directory']].join(' ')}></div></button>
            <button className={["system-button spritesheet-btn", styles['header-right']].join(' ')} disabled={!canEdit} onClick={() => createTextFile()}><div className={['spritesheet-btn-icon', styles['icon-create-file']].join(' ')}></div></button>
          </div>

          {t("finder.favorites")}
          <ul>
            <li><button className={`system-button ${styles['navigation-btn']} ${mobileClass}`} onClick={() => { onClickLocation('/Applications/'); }}>Applications</button></li>
            <li><button className={`system-button ${styles['navigation-btn']} ${mobileClass}`} onClick={() => { onClickLocation('/Users/joey/'); }}>Home</button></li>
            <li><button className={`system-button ${styles['navigation-btn']} ${mobileClass}`} onClick={() => { onClickLocation('/Users/joey/Desktop/'); }}>Desktop</button></li>
            <li><button className={`system-button ${styles['navigation-btn']} ${mobileClass}`} onClick={() => { onClickLocation('/Users/joey/Documents'); }}>Documents</button></li>
          </ul>
        </div>
        <div className={styles.folder}>
          <div className={styles.path}>
            { locations }
          </div>
          <FolderView directory={path} apis={application.apis} onFileOpen={onFileOpen} allowOverflow={true}></FolderView>
        </div>
      </div>
    </div>
  );
}
