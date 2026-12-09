import { baseUrl, sdkVersion } from "./config";
import AMSCreateObjectResponse from "./AMSCreateObjectResponse";
import AMSFileInfo from "./AMSFileInfo";
import AMSLogger from "./AMSLogger";
import AMSViewStatusResponse from "./AMSViewStatusResponse";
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

interface RequestCallback {
    resolve: CallableFunction,
    reject: CallableFunction
}

const iframePrefix = 'Microsoft_Omnichannel_AMSClient_Iframe_Window';

class FramedClient {
    private runtimeId: string;
    private baseUrl: string;
    private clientId: string;
    private iframeId: string;
    private origin: string;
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

    constructor(logger: AMSLogger | undefined = undefined, framedClientConfig: FramedClientConfig | undefined = undefined) {
        this.runtimeId = uuidv4();
        this.baseUrl = baseUrl;
        this.clientId = uuidv4();
        this.origin = window.location.origin;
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

        if (!this.messageListenerRegistered) {
            this.onMessageEvent(this.messageListener);
            this.messageListenerRegistered = true;
        }

        if (this.loadIframeState !== LoadIframeState.Loaded) {
            try {
                await this.loadIframe();
            } catch (error) {
                if (this.loadIframeState === LoadIframeState.Failed && this.messageListenerRegistered) {
                    window.removeEventListener('message', this.messageListener, true);
                    this.messageListenerRegistered = false;
                }
                this.scenarioMarker?.failScenario(FramedClientEventName.Setup, {
                    AMSClientRuntimeId: this.runtimeId,
                    ExceptionDetails: error instanceof Error ? error.message : String(error)
                });
                throw error;
            }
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

        this.skypeTokenAuth();
        this.debug && console.timeEnd('ams:initialize');
        this.scenarioMarker?.completeScenario(FramedClientEventName.Initialize, {
            AMSClientRuntimeId: this.runtimeId,
            ChatId: this.chatToken?.chatId
        });
    }

    public async skypeTokenAuth(chatToken: OmnichannelChatToken | null = null): Promise<void> {
        /* istanbul ignore next */
        this.debug && console.log(`[FramedClient][skypeAuth]`);
        this.debug && console.time('ams:skypeTokenAuth');
        const data = {
            chatToken: chatToken || this.chatToken
        };

        if(this.loadIframeState === LoadIframeState.NotLoaded) {
            await this.loadIframe();
        }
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

        if(this.loadIframeState === LoadIframeState.NotLoaded) {
            await this.loadIframe();
        }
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

        if(this.loadIframeState === LoadIframeState.NotLoaded) {
            await this.loadIframe();
        }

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

        if(this.loadIframeState === LoadIframeState.NotLoaded) {
            await this.loadIframe();
        }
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

        if(this.loadIframeState === LoadIframeState.NotLoaded) {
            await this.loadIframe();
        }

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
            return;
        }

        this.targetWindow.postMessage({
            runtimeId: this.runtimeId,
            clientId: this.clientId,
            requestId,
            eventType,
            eventName,
            ...data
        }, this.baseUrl);
    }

    public async handleEvent(event: MessageEvent): Promise<void> {  // eslint-disable-line @typescript-eslint/no-explicit-any
        const iframeOrigin = new URL(this.baseUrl || window.location.href, window.location.href).origin;
        if (event.origin !== this.origin && event.origin !== iframeOrigin) {
            return;
        }

        if (event.data.clientId !== this.clientId) {
            return;
        }

        /* istanbul ignore next */
        this.debug && console.log(event);

        // Finds target window to post message back
        if (event.source) {
             this.targetWindow = event.source as Window;
        }

        if (event.data.eventType === PostMessageEventType.Response) {
            /* istanbul ignore next */
            this.debug && console.log(`[FramedClient][Response]`);
            const { data } = event;

            if (event.data.eventName === PostMessageEventName.SkypeTokenAuth) {
                if (data.requestId in this.requestCallbacks) {
                    this.requestCallbacks[data.requestId].resolve();
                    delete this.requestCallbacks[data.requestId];
                }
            } else if (event.data.eventName === PostMessageEventName.CreateObject) {
                if (data.eventStatus === PostMessageEventStatus.Success) {
                    if (data.requestId in this.requestCallbacks) {
                        this.requestCallbacks[data.requestId].resolve(data.response as AMSCreateObjectResponse);
                        delete this.requestCallbacks[data.requestId];
                    }
                } else {
                    if (data.requestId in this.requestCallbacks) {
                        this.requestCallbacks[data.requestId].reject();
                        delete this.requestCallbacks[data.requestId];
                    }
                }
            } else if (event.data.eventName === PostMessageEventName.UploadDocument) {
                if (data.eventStatus === PostMessageEventStatus.Success) {
                    if (data.requestId in this.requestCallbacks) {
                        this.requestCallbacks[data.requestId].resolve(data.response as FileMetadata);
                        delete this.requestCallbacks[data.requestId];
                    }
                } else {
                    if (data.requestId in this.requestCallbacks) {
                        this.requestCallbacks[data.requestId].reject();
                        delete this.requestCallbacks[data.requestId];
                    }
                }
            } else if (event.data.eventName === PostMessageEventName.GetViewStatus) {
                if (data.requestId in this.requestCallbacks) {
                    this.requestCallbacks[data.requestId].resolve(data.response as AMSViewStatusResponse);
                    delete this.requestCallbacks[data.requestId];
                }
            } else if (event.data.eventName === PostMessageEventName.GetView) {
                if (data.requestId in this.requestCallbacks) {
                    this.requestCallbacks[data.requestId].resolve(data.response as Blob);
                    delete this.requestCallbacks[data.requestId];
                }
            } else if (event.data.eventName === PostMessageEventName.SendTelemetry) {
                this.logger?.log(data.logLevel, data.logData.Event, data.logData);
            }
        }
    }

    public dispose(): void {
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
                version = sdkVersion || require('../package.json').version; // eslint-disable-line @typescript-eslint/no-var-requires
                if (typeof version !== 'string' || !/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(version)) {
                    throw new Error('AMS client version is missing or invalid');
                }
            } catch (error) {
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

            const iframeUrl = `${this.baseUrl}/${version}/iframe.html`;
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