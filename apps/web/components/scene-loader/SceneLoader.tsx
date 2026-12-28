import { useEffect, useState, useSyncExternalStore } from "react";
import { LoadingManager } from "three";
import { Renderer, RendererScenes } from "../renderer/Renderer";
import { AssetManager, LoadingProgress, LoadingProgressEntry, UpdateAction } from "./AssetManager";
import { CablesLoader, DeskLoader, FloorLoader, KeyboardLoader, LightsLoader, MonitorLoader, MouseLoader, HydraLoader, NoopLoader, createRenderScenes, PlantLoader } from "./AssetLoaders";
import { detectWebGL2, isDebug, isMobileDevice } from "./util";
import styles from './SceneLoader.module.css';

function createSpacer(source: string, length: number, fill: string = '\xa0') {
  let spacer = '\xa0';

  for (let i = 0; i < length - 1 - source.length; i++) { spacer += fill; }

  return spacer + '\xa0';
}

function ResourceLoadingStatus(loadingProgress: LoadingProgress) {
  const progress = loadingProgress.progress();

  if (progress.loaded === progress.total) {
    return (<h3>Finished loading resources</h3>);
  }

  return (<h3>Loading resources ({progress.loaded}/{progress.total})</h3>);
}

function DisplayResource(entry: LoadingProgressEntry) {
  const total = 2;
  let state = 0;

  state += Number(entry.downloaded);
  state += Number(entry.processed);

  const displayState = <>({state}/{total})</>;

  return <li style={{ fontFamily: 'monospace' }} key={entry.name}>{entry.name}{createSpacer(entry.name, 30, '.')}{displayState}</li>;
}

function OperatingSystemStats() {
  const name = "Joey de Ruiter";
  const company = "Joeysoft, bv.";

  const spacer = 16;

  return (<>
    <div>
      <span className={styles['bold']}>{name}</span>
      {createSpacer(name, spacer)}
      <span>Released: april 1998</span>
    </div>
    <div>
      <span className={styles['bold']}>{company}</span>
      {createSpacer(company, spacer)}
      <span>Magi (C)1998 Joeysoft, bv</span>
    </div>
    <br/>
  </>);
}

function ShowLoadingResources(loadingProgress: LoadingProgress) {
  const resources = loadingProgress.listAllEntries();

  const resourceLoadingItems = ResourceLoadingStatus(loadingProgress);
  const resourceListItems = resources.map(DisplayResource);

  return (<>
    <div>
      {resourceLoadingItems}
      <ul>{resourceListItems}</ul>
    </div>
  </>);
}

function subscribeToResize(onResize: () => void): () => void {
  window.addEventListener('resize', onResize);

  return () => { window.removeEventListener('resize', onResize); };
}

// WebGL support doesn't change while the page is open
function subscribeToNothing(): () => void {
  return () => {};
}

function ShowUserMessage(props: { onClick: () => void }) {
  const onClick = props.onClick;
  const smallWindow = useSyncExternalStore(subscribeToResize, isMobileDevice, () => false);

  return (<>
    <div className={styles['user-message']}>
      <div className={styles['user-message-position-container']}>
        <div className={styles['user-message-container']}>
          <h1>Portfolio of Joey de Ruiter</h1>
          {smallWindow && <p className={styles['warning']}>WARNING: This portfolio is best experienced on a desktop, laptop or a tablet computer</p>}
          <p>If you&apos;re interested, you can download my CV from <a href="/assets/cv/Joey_de_Ruiter_resume.pdf" target="_blank">here</a>.</p>

          <p>
            <span className={styles['continue-text']}>Click continue to begin</span>
            <span className={styles['blinking-cursor']}></span>
          </p>
          <div className={styles['button-center-container']}>
            <button onClick={onClick}>Continue</button>
          </div>
        </div>
      </div>
    </div>
  </>);
}

function ShowBios() {
  const magi1 = "Melchior-Magi 1";
  const magi2 = "Balthasar-Magi 2";
  const magi3 = "Casper-Magi 3";

  const length = 30;


  return (<>
    <div>
      <p>Magi, Joeysoft, bv - 1998-2024</p>
      <h3>Components</h3>
      <ul>
        <li>{magi1}{createSpacer(magi1, length, '.')}Linked</li>
        <li>{magi2}{createSpacer(magi2, length, '.')}Linked</li>
        <li>{magi3}{createSpacer(magi3, length, '.')}Linked</li>
      </ul>
    </div>
  </>);
}

function DisplayWebGLError() {
  return (
    <div className={styles['loading-progress']}>
      <OperatingSystemStats/>
      <div className={styles['error-container']}>
        <h3>ERROR: No WebGL 2 detected</h3>
        <p>WebGL 2 is required to run this site.</p>
        <p>Please enable it or switch to a browser that supports WebGL 2</p>
        <p>Or if you want to download my CV, you can do so from <a href="/assets/cv/Joey_de_Ruiter_resume.pdf" target="_blank">here</a>.</p>
      </div>
    </div>
  );
}

function DisplayLoadingProgress(props: { loadingProgress: LoadingProgress }) {
  const loadingProgress = props.loadingProgress;

  const loadingResources = ShowLoadingResources(loadingProgress);

  return (<>
    <div className={styles['loading-progress']}>
      <OperatingSystemStats/>
      <ShowBios/>
      {loadingResources}
      <DisplayLoadingFooter/>
    </div>
  </>);
}

function DisplayLoadingFooter() {
  return (
    <>
      <br/>
      <div>
        <p>Loading taking a while? Take a sneak peak at my <a href="/assets/cv/Joey_de_Ruiter_resume.pdf" target="_blank">resume</a>.</p>
      </div>
    </>
  );
}

function LoadingUnderscore() {
  return (<>
    <div className={styles['loading-underscore']}>
      <span className={styles['blinking-cursor']}></span>
    </div>
  </>);
}


export function SceneLoader() {
  const [loading, setLoading] = useState(true);
  const [showProgress, setShowProgress] = useState(true);
  const [showMessage, setShowMessage] = useState(true);
  const [showLoadingUnderscore, setLoadingUnderscore] = useState(true);

  const [scenes] = useState<RendererScenes>(createRenderScenes);
  const [actions, setActions] = useState<UpdateAction[]>([]);

  const [loadingProgress, setLoadingProgress] = useState<LoadingProgress | null>(null);

  // This is unknown (null) on the server
  const supportsWebGL = useSyncExternalStore<boolean | null>(subscribeToNothing, detectWebGL2, () => null);

  useEffect(() => {
    if (!supportsWebGL) { return; }

    const manager = new AssetManager(scenes, new LoadingManager());

    manager.init(isDebug());
    manager.reset();

    manager.add('Linked to Magi-1', NoopLoader());
    manager.add('Linked to Magi-2', NoopLoader());
    manager.add('Linked to Magi-3', NoopLoader());
    manager.add('Loading desk', DeskLoader());
    manager.add('Loading cables', CablesLoader());
    manager.add('Loading mouse', MouseLoader());
    manager.add('Loading lights', LightsLoader());
    manager.add('Loading floor', FloorLoader());
    manager.add('Loading plant', PlantLoader());
    manager.add('Loading Alchemical Hydra', HydraLoader());
    manager.add('Loading keyboard', KeyboardLoader());
    manager.add('Loading monitor', MonitorLoader());

    const abortController = new AbortController();

    const fetchData = async () => {
      const { updateActions } = await manager.load(abortController.signal, () => {
        setLoadingProgress(manager.loadingProgress());
      });

      if (!abortController.signal.aborted) {
        setActions(updateActions);
        setLoading(false);
      }
    };

    fetchData().catch((error: unknown) => { console.error("Unable to load the scene", error); });

    return () => {
      abortController.abort();
    };
  }, [scenes, supportsWebGL]);

  useEffect(() => {
    if (!loadingProgress) { return; }

    if (!loadingProgress.isDoneLoading()) { return; }

    const debug = isDebug();

    const progressTimeout = setTimeout(() => { setShowProgress(false); }, debug ? 0 : 100);
    const messageTimeout = setTimeout(() => {
      setLoadingUnderscore(false);
      // If a user has a mobile phone with a small screen, display the warning
      // Otherwise we just hide it
      if (debug || !isMobileDevice()) { setShowMessage(false); }
    }, debug ? 0 : 700);

    return () => {
      clearTimeout(progressTimeout);
      clearTimeout(messageTimeout);
    };
  }, [loadingProgress]);

  if (supportsWebGL === null) { return <></>; }
  if (supportsWebGL === false) { return DisplayWebGLError(); }

  return (<>
    { showProgress && loadingProgress && <DisplayLoadingProgress loadingProgress={loadingProgress}/> }
    { showLoadingUnderscore && <LoadingUnderscore/> }
    { showMessage && <ShowUserMessage onClick={() => setShowMessage(false)}/> }
    <Renderer
      loading={loading}
      showMessage={showMessage}

      scenes={scenes}
      actions={actions}
    />
  </>);
}
