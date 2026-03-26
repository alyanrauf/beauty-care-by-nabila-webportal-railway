import { GoogleGenAI, Modality, LiveServerMessage } from "@google/genai";
import { pcmToBase64 } from "./audioUtils";

declare global {
  interface Window {
    bcnSettings?: {
      root: string;
      nonce: string;
    };
  }
}

export interface LiveAudioCallbacks {
  onAudioData: (base64: string) => void;
  onInterrupted: () => void;
  onTranscription: (text: string, isModel: boolean) => void;
  onTurnComplete?: () => void;
  onStatusChange: (status: 'connecting' | 'open' | 'closed' | 'error') => void;
  onToolCall?: (name: string, args: any) => Promise<any>;
}

export class LiveAudioService {
  private ws: WebSocket | null = null;
  private callbacks: LiveAudioCallbacks;

  constructor(callbacks: LiveAudioCallbacks) {
    this.callbacks = callbacks;
  }

  async connect(systemInstruction: string, tools: any[]) {
    this.callbacks.onStatusChange('connecting');

    try {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const host = window.location.host;
      this.ws = new WebSocket(`${protocol}//${host}/api/live-proxy`);

      this.ws.onopen = () => {
        if (this.ws) {
          this.ws.send(JSON.stringify({
            type: "setup",
            systemInstruction,
            tools
          }));
        }
      };

      this.ws.onmessage = async (event) => {
        const message = JSON.parse(event.data);

        if (message.type === "open") {
          this.callbacks.onStatusChange('open');
        } else if (message.type === "message") {
          const msg = message.data;
          if (msg.serverContent?.modelTurn?.parts) {
            for (const part of msg.serverContent.modelTurn.parts) {
              if (part.inlineData) {
                this.callbacks.onAudioData(part.inlineData.data);
              }
              if (part.text) {
                this.callbacks.onTranscription(part.text, true);
              }
            }
          }

          const inputTranscription = (msg.serverContent as any)?.inputAudioTranscription;
          if (inputTranscription?.text) {
            this.callbacks.onTranscription(inputTranscription.text, false);
          }

          if (msg.serverContent?.interrupted) {
            this.callbacks.onInterrupted();
          }

          if (msg.serverContent?.turnComplete) {
            if (this.callbacks.onTurnComplete) {
              this.callbacks.onTurnComplete();
            }
          }

          if (msg.toolCall) {
            for (const call of msg.toolCall.functionCalls) {
              if (this.callbacks.onToolCall) {
                const result = await this.callbacks.onToolCall(call.name, call.args);
                if (this.ws) {
                  this.ws.send(JSON.stringify({
                    type: "toolResponse",
                    data: {
                      functionResponses: [{
                        name: call.name,
                        id: call.id,
                        response: { result }
                      }]
                    }
                  }));
                }
              }
            }
          }
        } else if (message.type === "close") {
          this.callbacks.onStatusChange('closed');
          this.ws = null;
        } else if (message.type === "error") {
          console.error("Live Proxy Error:", message.error);
          this.callbacks.onStatusChange('error');
        }
      };

      this.ws.onclose = () => {
        this.callbacks.onStatusChange('closed');
        this.ws = null;
      };

      this.ws.onerror = (error) => {
        console.error("WebSocket Error:", error);
        this.callbacks.onStatusChange('error');
      };

    } catch (error) {
      console.error("Failed to connect to Live Proxy:", error);
      this.callbacks.onStatusChange('error');
    }
  }

  sendAudio(pcmData: Int16Array) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        type: "realtimeInput",
        data: {
          audio: {
            data: pcmToBase64(pcmData),
            mimeType: 'audio/pcm;rate=16000'
          }
        }
      }));
    }
  }

  sendText(text: string) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({
        type: "realtimeInput",
        data: {
          text
        }
      }));
    } else {
      console.warn("Cannot send text: No active session");
    }
  }

  disconnect() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
