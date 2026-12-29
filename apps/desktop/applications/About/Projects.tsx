import { useEffect, useState } from "react";
import { SubViewNavigation, SubViewParams } from "./AboutView";
import styles from './AboutView.module.css';
import { Project, projectDocumentPath, projectLanguage } from "@/apis/FileSystem/Projects";
import { renderDocument } from "@/apis/FileSystem/Document";

export function ProjectPage(props: { project: Project, params: SubViewParams }) {
  const { project, params } = props;
  const fs = params.fileSystem;
  const t = params.translate;

  const [, setRevision] = useState(0);

  const path = projectDocumentPath(project, projectLanguage(params.language));
  const documentResult = fs.getDocument(path);
  const documentNode = documentResult.ok ? documentResult.value : null;

  useEffect(() => {
    if (!documentNode) { return; }

    return fs.subscribe(documentNode, () => setRevision(revision => revision + 1));
  }, [fs, documentNode]);

  function openContactApp() {
    params.manager.open('/Applications/Contact.app');
  }

  function openDocument() {
    params.manager.open(`"${path}"`);
  }

  function englishContent() {
    const contact = (<>
      <p>If you have any questions or comments, please contact me via the <a onClick={() => openContactApp()} href='#contact'>contact application</a> or shoot me an email at <a href="mailto:contact@joeyderuiter.me">contact@joeyderuiter.me</a></p>
    </>);

    return { contact };
  }

  function dutchContent() {
    const contact = (<>
      <p>Als je opmerkingen of vragen hebt, neem contact met mij op via de <a onClick={() => openContactApp()} href='#contact'>contact applicatie</a> of schiet een mailtje naar met via <a href='mailto:contact@joeyderuiter.me'>contact@joeyderuiter.me</a></p>
    </>);

    return { contact };
  }

  const content = params.language === 'nl' ? dutchContent() : englishContent();
  const backToProjects = params.language === 'nl' ? 'Terug naar projecten' : 'Back to projects';

  const documentContent = documentNode
    // eslint-disable-next-line @typescript-eslint/naming-convention
    ? <div className="document-content" dangerouslySetInnerHTML={{ __html: renderDocument(documentNode.content, fs, 'view') }} />
    : <p>{t('about.project_document_missing', { path })}</p>;

  return (<>
    <div data-subpage className={styles['subpage']}>
      { SubViewNavigation(params) }
      <div data-subpage-content className={styles['subpage-content']}>
        <div className={styles['project-header']}>
          <h1>{project.title}</h1>
          { documentNode && <button onClick={openDocument} className={styles['button-link']}>{t('about.open_in_edit_text')}</button> }
        </div>
        <button onClick={() => params.changeParent('projects')} className={styles['button-link']}>{backToProjects}</button>

        { documentContent }

        <h3>Contact</h3>
        { content.contact }

        <button onClick={() => params.changeParent('projects')} className={styles['button-link']}>{backToProjects}</button>
      </div>
    </div>
  </>);
}
