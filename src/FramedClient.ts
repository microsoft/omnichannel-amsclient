import { baseUrl, sdkVersion } from "./config";
import AMSFileInfo from "./AMSFileInfo";
import AMSLogger from "./AMSLogger";
import { createOperationError } from "./AMSOperationError";
import FileMetadata from "./FileMetadata";
import FramedClientConfig from "./FramedClientConfig";
import FramedClientEventName from "./FramedClientEventName";
import GlobalConfiguration from "./GlobalConfiguration";
import InitConfig from "./InitConfig";
import OmnichannelChatToken from "./OmnichannelChatToken";
import PostMessageEventName from "./PostMessageEventName";
import PostMessageEventStatus from "./PostMessageEventStatus";
import PostMessageEventType from "./PostMessageEventType";
import PostMessageRequestData from "./PostMessageRequestData";
import platform from "./utils/platform";
import ScenarioMarker from "./telemetry/ScenarioMarker";
import { uuidv4 } from "./utils/uuid";

export enum LoadIframeState {
    Loading,
    Loaded,
    Failed,
    NotLoaded
}

export const supportsRegionalVersionedIframe = true;

interface SkypeTokenAuthFailure {
    failed: true;
    status?: number;
}

interface RequestCallback {
    resolve: CallableFunction,
    reject: CallableFunction
}

const iframePrefix = 'Microsoft_Omnichannel_AMSClient_Iframe_Window';
const microsoftCdnHostPattern = /^oc-cdn-[a-z0-9-]+\.azureedge\.(?:net|us)$/;
const microsoftCdnHosts = ['ocprodocprodnamgs.blob.core.usgovcloudapi.net'];

class FramedClient {
    private runtimeId: string;
    private baseUrl: string;
    private clientId: string;
    private iframeId: string;
    private targetWindow?: Window; // Reference of window object that sent the message
    private requestCallbacks: Record<string, RequestCallback>;  // eslint-disable-line @typescript-eslint/no-explicit-any
    private debug: boolean;
    private chatToken!: OmnichannelChatToken;
    private logger?: AMSLogger;
    private loadIframeState: LoadIframeState;
    private iframeLoading?: Promise<void>;
    private cancelIframeLoading?: () => void;
    private iframeElement?: HTMLIFrameElement;
    private scenarioMarker?: ScenarioMarker;
    private messageListener = (event: MessageEvent): void => { void this.handleEvent(event); };
    private messageListenerRegistered = false;
    private skypeTokenAuthSeq = 0;

    constructor(logger: AMSLogger | undefined = undefined, framedClientConfig: FramedClientConfig | undefined = undefined) {
        this.runtimeId = uuidv4();
        this.baseUrl = baseUrl;
        this.clientId = uuidv4();
        this.requestCallbacks = {};
        this.debug = false;
        this.loadIframeState = LoadIframeState.NotLoaded;
        this.logger = logger;
        this.iframeId = iframePrefix;

        if (this.logger) {
            this.scenarioMarker = new ScenarioMarker(this.logger);
        }

        if (framedClientConfig && framedClientConfig.baseUrl) {
            this.baseUrl = framedClientConfig.baseUrl;
        }

        if (framedClientConfig && framedClientConfig.multiClient) {
            this.iframeId = this.clientId;
        }
    }

    /* istanbul ignore next */
    public setDebug(flag: boolean): void {
        this.debug = flag;

    }

    public async setup(): Promise<void> {
        this.scenarioMarker?.startScenario(FramedClientEventName.Setup, {
            AMSClientRuntimeId: this.runtimeId
        });

        this.debug && console.log(`[FramedClient][setup]`);
        this.debug && console.time('ams:setup');
        if (!platform.isBrowser()) {
            throw new Error('FramedMode was used in non-Web platform');
        }

        try {
            await this.ensureIframeLoaded();
        } catch (error) {
            this.scenarioMarker?.failScenario(FramedClientEventName.Setup, {
                AMSClientRuntimeId: this.runtimeId,
                ExceptionDetails: error instanceof Error ? error.message : String(error)
            });
            throw error;
        }

        this.scenarioMarker?.completeScenario(FramedClientEventName.Setup, {
            AMSClientRuntimeId: this.runtimeId
        });

        this.debug && console.timeEnd('ams:setup');

    }

    public async initialize(initConfig: InitConfig): Promise<void> {
        this.chatToken = initConfig.chatToken;

        this.scenarioMarker?.startScenario(FramedClientEventName.Initialize, {
            AMSClientRuntimeId: this.runtimeId,
            ChatId: this.chatToken?.chatId
        });

        /* istanbul ignore next */
        this.debug && console.log(`[FramedClient][initialize]`);
        this.debug && console.time('ams:initialize');

        const authProps = { AMSClientRuntimeId: this.runtimeId, ChatId: this.chatToken?.chatId };
        const seq = ++this.skypeTokenAuthSeq;
        this.scenarioMarker?.cancelScenario(FramedClientEventName.SkypeTokenAuth);
        this.scenarioMarker?.startScenario(FramedClientEventName.SkypeTokenAuth, authProps);
        this.skypeTokenAuth().then((result) => {
            if (seq !== this.skypeTokenAuthSeq) {
                return;
            }
            if (result && result.failed) {
                this.scenarioMarker?.failScenario(FramedClientEventName.SkypeTokenAuth, {
                    ...authProps,
                    ExceptionDetails: `SkypeTokenAuth failed${result.status !== undefined ? ` with status ${result.status}` : ''}`
                });
                return;
            }
            this.scenarioMarker?.completeScenario(FramedClientEventName.SkypeTokenAuth, authProps);
        }).catch((error) => {
            if (seq !== this.skypeTokenAuthSeq) {
                return;
            }
            this.scenarioMarker?.failScenario(FramedClientEventName.SkypeTokenAuth, {
                ...authProps,
                ExceptionDetails: error instanceof Error ? error.message : String(error)
            });
        });
        this.debug && console.timeEnd('ams:initialize');
        this.scenarioMarker?.completeScenario(FramedClientEventName.Initialize, {
            AMSClientRuntimeId: this.runtimeId,
            ChatId: this.chatToken?.chatId
        });
    }

    public async skypeTokenAuth(chatToken: OmnichannelChatToken | null = null): Promise<SkypeTokenAuthFailure | void> {
        /* istanbul ignore next */
        this.debug && console.log(`[FramedClient][skypeAuth]`);
        this.debug && console.time('ams:skypeTokenAuth');
        const data = {
            chatToken: chatToken || this.chatToken
        };

        await this.ensureIframeLoaded();
        this.debug && console.timeEnd('ams:skypeTokenAuth');
        return new Promise((resolve, reject) => {
            this.postMessage(PostMessageEventType.Request, PostMessageEventName.SkypeTokenAuth, data, resolve, reject);
        })
    }

    public async createObject(id: string, file: File, chatToken: OmnichannelChatToken | null = null, supportedImagesMimeTypes: string[] = []): Promise<void> {
        /* istanbul ignore next */
        this.debug && console.log(`[FramedClient][createObject]`);
        this.debug && console.time('ams:createObject');
        const data = {
            id,
            file,
            chatToken: chatToken || this.chatToken,
            supportedImagesMimeTypes
        };

        await this.ensureIframeLoaded();
        this.debug && console.timeEnd('ams:createObject');
        return new Promise((resolve, reject) => {
            this.postMessage(PostMessageEventType.Request, PostMessageEventName.CreateObject, data, resolve, reject);
        })
    }

    public async uploadDocument(documentId: string, file: File | AMSFileInfo, chatToken: OmnichannelChatToken | null = null, supportedImagesMimeTypes: string[] = []): Promise<void> {
        /* istanbul ignore next */
        this.debug && console.log(`[FramedClient][uploadDocument]`);
        this.debug && console.time('ams:uploadDocument');
        const data = {
            documentId,
            file,
            chatToken: chatToken || this.chatToken,
            supportedImagesMimeTypes
        };

        await this.ensureIframeLoaded();

        this.debug && console.timeEnd('ams:uploadDocument');
        return new Promise((resolve, reject) => {
            this.postMessage(PostMessageEventType.Request, PostMessageEventName.UploadDocument, data, resolve, reject);
        })
    }

    public async getViewStatus(fileMetadata: FileMetadata, chatToken: OmnichannelChatToken | null = null, supportedImagesMimeTypes: string[] = []): Promise<void> {
        this.debug && console.log(`[FramedClient][getViewStatus]`);
        this.debug && console.time('ams:getViewStatus');
        const data = {
            fileMetadata,
            chatToken: chatToken || this.chatToken,
            supportedImagesMimeTypes
        }

        await this.ensureIframeLoaded();
        this.debug && console.timeEnd('ams:getViewStatus');
        return new Promise((resolve, reject) => {
            this.postMessage(PostMessageEventType.Request, PostMessageEventName.GetViewStatus, data, resolve, reject);
        })
    }

    public async getView(fileMetadata: FileMetadata, viewLocation: string, chatToken: OmnichannelChatToken | null = null, supportedImagesMimeTypes: string[] = []): Promise<void> {
        this.debug && console.log(`[FramedClient][getView]`);
        this.debug && console.time('ams:getView');
        const data = {
            fileMetadata,
            viewLocation,
            chatToken: chatToken || this.chatToken,
            supportedImagesMimeTypes
        }

        await this.ensureIframeLoaded();

        this.debug && console.timeEnd('ams:getView');
        return new Promise((resolve, reject) => {
            this.postMessage(PostMessageEventType.Request, PostMessageEventName.GetView, data, resolve, reject);
        })
    }

    public async fetchBlob(contentUrl: string): Promise<Blob> {
        try {
            const response = await fetch(contentUrl);
            const blobResponse = await response.blob();
            return blobResponse;
        } catch (error) {
            !GlobalConfiguration.silentError && console.log(error);
            throw new Error('fetchBlob');
        }
    }

    public onMessageEvent(cb: (event: MessageEvent) => void): void {
        window.addEventListener("message", cb, true);
    }

    public postMessage(eventType: PostMessageEventType, eventName: PostMessageEventName, data: PostMessageRequestData = {}, resolve: CallableFunction = (data: any) => ({}), reject: CallableFunction = (data: any) => ({})): void {  // eslint-disable-line @typescript-eslint/no-explicit-any, @typescript-eslint/no-unused-vars
        const requestId = uuidv4();
        this.requestCallbacks[requestId] = {
            resolve,
            reject
        }

        if (!this.targetWindow) {
            !GlobalConfiguration.silentError && console.error('Target window not found!');
            delete this.requestCallbacks[requestId];
            reject(new Error('AMS iframe is not loaded'));
            return;
        }

        this.targetWindow.postMessage({
            runtimeId: this.runtimeId,
            clientId: this.clientId,
            requestId,
            eventType,
            eventName,
            replyOnFailure: true,
            ...data
        }, this.baseUrl);
    }

    public async handleEvent(event: MessageEvent): Promise<void> {  // eslint-disable-line @typescript-eslint/no-explicit-any
        const iframeOrigin = new URL(this.baseUrl || window.location.href, window.location.href).origin;
        if (!this.targetWindow || event.source !== this.targetWindow ||
            event.origin !== iframeOrigin || event.data?.clientId !== this.clientId) {
            return;
        }

        /* istanbul ignore next */
        this.debug && console.log(event);

        if (event.data.eventType === PostMessageEventType.Response) {
            /* istanbul ignore next */
            this.debug && console.log(`[FramedClient][Response]`);
            const { data } = event;

            if (event.data.eventName === PostMessageEventName.SkypeTokenAuth) {
                // Resolves even on failure: initialize() does not await it, so rejecting would be unhandled.
                if (data.requestId in this.requestCallbacks) {
                    const failed = data.eventStatus === PostMessageEventStatus.Failure;
                    this.requestCallbacks[data.requestId].resolve(failed ? { failed: true, status: data.error?.status } : undefined);
                    delete this.requestCallbacks[data.requestId];
                }
            } else if (event.data.eventName === PostMessageEventName.CreateObject) {
                this.settleRequest(data, 'createObject');
            } else if (event.data.eventName === PostMessageEventName.UploadDocument) {
                this.settleRequest(data, 'uploadDocument');
            } else if (event.data.eventName === PostMessageEventName.GetViewStatus) {
                this.settleRequest(data, 'getViewStatus');
            } else if (event.data.eventName === PostMessageEventName.GetView) {
                this.settleRequest(data, 'getView');
            } else if (event.data.eventName === PostMessageEventName.SendTelemetry) {
                this.logger?.log(data.logLevel, data.logData.Event, data.logData);
            }
        }
    }

    private settleRequest(data: any, operation: string): void {  // eslint-disable-line @typescript-eslint/no-explicit-any
        if (!(data.requestId in this.requestCallbacks)) {
            return;
        }

        const callback = this.requestCallbacks[data.requestId];
        delete this.requestCallbacks[data.requestId];

        if (data.eventStatus === PostMessageEventStatus.Success) {
            callback.resolve(data.response);
        } else {
            callback.reject(createOperationError(operation, data.error));
        }
    }

    public dispose(): void {
        this.skypeTokenAuthSeq++;
        this.scenarioMarker?.cancelScenario(FramedClientEventName.SkypeTokenAuth);
        this.cancelIframeLoading?.();
        if (this.messageListenerRegistered) {
            window.removeEventListener('message', this.messageListener, true);
            this.messageListenerRegistered = false;
        }
        this.iframeLoading = undefined;
        this.iframeElement?.remove();
        this.iframeElement = undefined;
        this.targetWindow = undefined;
        this.requestCallbacks = {};
        this.loadIframeState = LoadIframeState.NotLoaded;
    }

    private isDefaultCdnHost(): boolean {
        try {
            const hostname = new URL(this.baseUrl).hostname;
            return microsoftCdnHostPattern.test(hostname) || microsoftCdnHosts.includes(hostname);
        } catch {
            return false;
        }
    }

    private async ensureIframeLoaded(): Promise<void> {
        if (!this.messageListenerRegistered) {
            this.onMessageEvent(this.messageListener);
            this.messageListenerRegistered = true;
        }
        if (this.loadIframeState !== LoadIframeState.Loaded) {
            try {
                await this.loadIframe();
            } catch (error) {
                if (this.loadIframeState === LoadIframeState.Failed) {
                    this.targetWindow = undefined;
                    if (this.messageListenerRegistered) {
                        window.removeEventListener('message', this.messageListener, true);
                        this.messageListenerRegistered = false;
                    }
                }
                throw error;
            }
        }
    }

    private async loadIframe(): Promise<void> {
        const IFRAME_LOAD_TIMEOUT_MS = 10000;

        if (this.iframeLoading) {
            return this.iframeLoading;
        }

        const loading = new Promise<void>((resolve, reject) => {
            this.scenarioMarker?.startScenario(FramedClientEventName.LoadIframe, {
                AMSClientRuntimeId: this.runtimeId
            });

            this.debug && console.log(`[FramedClient][loadIframe]`);
            this.debug && console.time('ams:loadIframe');
            let version: string;
            try {
                version = sdkVersion || require('../package.json').version; // eslint-disable-line @typescript-eslint/no-require-imports
                if (typeof version !== 'string' || !/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(version)) {
                    throw new Error('AMS client version is missing or invalid');
                }
            } catch {
                this.loadIframeState = LoadIframeState.Failed;
                const exceptionDetails = {
                    Reason: 'InvalidVersion',
                    Message: `Cannot load AMS iframe at ${this.baseUrl}: AMS client version is missing or invalid`
                };
                this.scenarioMarker?.failScenario(FramedClientEventName.LoadIframe, {
                    AMSClientRuntimeId: this.runtimeId,
                    ExceptionDetails: JSON.stringify(exceptionDetails)
                });
                reject(new Error(exceptionDetails.Message));
                return;
            }

            // The default Microsoft CDN does not host prereleases, so they load the latest stable iframe.
            // A custom host keeps the exact version.
            const pathVersion = version.split('+')[0].includes('-') && this.isDefaultCdnHost() ? 'latest' : version;
            const iframeUrl = `${this.baseUrl}/${pathVersion}/iframe.html`;
            if (document.getElementById(this.iframeId)) {
                const message = `Cannot load AMS iframe ${iframeUrl}: iframe ID is already in use`;
                this.loadIframeState = LoadIframeState.Failed;
                this.scenarioMarker?.failScenario(FramedClientEventName.LoadIframe, {
                    AMSClientRuntimeId: this.runtimeId,
                    ExceptionDetails: JSON.stringify({ Reason: 'IframeIdInUse', Message: message })
                });
                reject(new Error(message));
                return;
            }

            const iframeElement: HTMLIFrameElement = document.createElement('iframe');
            this.iframeElement = iframeElement;
            iframeElement.id = this.iframeId;
            iframeElement.src = `${iframeUrl}?clientId=${this.clientId}&debug=${this.debug}&telemetry=true`;
            this.loadIframeState = LoadIframeState.Loading;

            const fail = (reason: string): void => {
                const message = `AMS iframe ${iframeUrl} ${reason}`;
                clearTimeout(timeoutId);
                window.removeEventListener('message', onReady);
                iframeElement.removeEventListener('error', onError);
                this.cancelIframeLoading = undefined;
                this.loadIframeState = LoadIframeState.Failed;
                this.targetWindow = undefined;
                this.scenarioMarker?.failScenario(FramedClientEventName.LoadIframe, {
                    AMSClientRuntimeId: this.runtimeId,
                    ExceptionDetails: JSON.stringify({ Reason: 'LoadIframeFailed', Message: message })
                });
                iframeElement.remove();
                this.iframeElement = undefined;
                reject(new Error(message));
            };

            const onReady = (event: MessageEvent): void => {
                if (event.origin !== new URL(iframeUrl, window.location.href).origin ||
                    !iframeElement.contentWindow || event.source !== iframeElement.contentWindow ||
                    event.data?.clientId !== this.clientId ||
                    event.data?.eventType !== PostMessageEventType.Response ||
                    event.data?.eventName !== PostMessageEventName.IframeLoaded ||
                    event.data?.eventStatus !== PostMessageEventStatus.Success) {
                    return;
                }
                clearTimeout(timeoutId);
                window.removeEventListener('message', onReady);
                iframeElement.removeEventListener('error', onError);
                this.cancelIframeLoading = undefined;
                this.targetWindow = iframeElement.contentWindow;
                this.loadIframeState = LoadIframeState.Loaded;
                this.scenarioMarker?.completeScenario(FramedClientEventName.LoadIframe, {
                    AMSClientRuntimeId: this.runtimeId
                });
                resolve();
            };
            const onError = (): void => fail('failed to load');
            const timeoutId = setTimeout(() => fail(`did not complete the handshake within ${IFRAME_LOAD_TIMEOUT_MS}ms`), IFRAME_LOAD_TIMEOUT_MS);
            this.cancelIframeLoading = () => fail('was disposed before the handshake');
            window.addEventListener('message', onReady);
            iframeElement.addEventListener('error', onError, { once: true });
            document.head.append(iframeElement);
            this.debug && console.timeEnd('ams:loadIframe');
        });
        this.iframeLoading = loading;
        try {
            await loading;
        } catch (error) {
            if (this.iframeLoading === loading) {
                this.iframeLoading = undefined;
            }
            throw error;
        }
    }
}

export default FramedClient;