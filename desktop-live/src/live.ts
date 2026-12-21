import {GoogleGenAI,Modality,type LiveServerMessage,type Session} from '@google/genai'
import {MODEL,explainError,type JarvisAPI,type LiveStatus} from '../electron/shared'
import {appendCaption,pcmToBase64,Playback} from './audio'
import worklet from './capture.worklet.js?raw'
export type View={status:LiveStatus;level:number;user:string;assistant:string;message:string}
type Run={capture:AudioContext;output:AudioContext;session?:Session;stream?:MediaStream;node?:AudioWorkletNode;source?:MediaStreamAudioSourceNode;silent?:GainNode;playback:Playback;user:string;assistant:string;turnDone:boolean;configured:boolean;wait?:ReturnType<typeof setTimeout>;rejectSetup?:(error:Error)=>void}
export class LiveController {
  private run:Run|null=null
  private view:View={status:'idle',level:0,user:'',assistant:'',message:''}
  constructor(private api:JarvisAPI,private notify:(view:View)=>void){}
  private update(patch:Partial<View>){this.view={...this.view,...patch};this.notify(this.view)}
  toggle(){if(this.run)this.stop();else void this.start()}
  stop(message='',error=false){
    const r=this.run;this.run=null
    if(r){
      clearTimeout(r.wait);r.rejectSetup?.(new Error('cancelled'));r.rejectSetup=undefined
      if(r.node){r.node.port.onmessage=null;r.node.disconnect();r.node.port.close()}
      r.source?.disconnect();r.silent?.disconnect();r.stream?.getTracks().forEach(t=>t.stop());r.playback.clear()
      try{r.session?.close()}catch{}
      void r.capture.close().catch(()=>{});void r.output.close().catch(()=>{})
    }
    this.api.active(false);this.update({status:error?'error':'idle',level:0,message})
  }
  async start(){
    if(this.run)return
    let capture:AudioContext|undefined,output:AudioContext|undefined
    try{capture=new AudioContext({sampleRate:16000,latencyHint:'interactive'});output=new AudioContext({sampleRate:24000,latencyHint:'interactive'})}
    catch{void capture?.close().catch(()=>{});void output?.close().catch(()=>{});this.update({status:'error',message:'Não consegui iniciar o áudio neste computador.'});return}
    const r:Run={capture,output,user:'',assistant:'',turnDone:true,configured:false,playback:undefined as unknown as Playback}
    r.playback=new Playback(output,n=>{if(this.run===r)this.update({level:n})},()=>{if(this.run===r)this.update({status:'listening',level:0})})
    this.run=r;this.api.active(true);this.update({status:'connecting',message:'Conectando ao Gemini Live…',user:'',assistant:'',level:0})
    const owns=()=>this.run===r
    r.wait=setTimeout(()=>{if(owns())this.stop('O áudio ou a conexão demorou demais. Tente novamente.',true)},45000)
    try {
      await Promise.all([capture.resume(),output.resume()]);if(!owns())return
      const configured=await this.api.configured();if(!owns())return
      if(!configured){this.stop('Chave Gemini ausente. Abra Configurar Gemini pelo menu da esfera.',true);return}
      if(capture.sampleRate!==16000)throw new Error('microphone sample rate')
      const media=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false})
      if(!owns()){media.getTracks().forEach(t=>t.stop());return}
      r.stream=media;for(const t of media.getAudioTracks())t.onended=()=>{if(owns())this.stop('Microfone desconectado. Clique para tentar novamente.',true)}
      const workletUrl=URL.createObjectURL(new Blob([worklet],{type:'text/javascript'}))
      try{await capture.audioWorklet.addModule(workletUrl)}finally{URL.revokeObjectURL(workletUrl)}
      if(!owns())return
      const token=await this.api.token();if(!owns())return
      if(!token.ok){this.stop(token.message,true);return}
      const client=new GoogleGenAI({apiKey:token.token,httpOptions:{apiVersion:'v1beta'}})
      // SetupComplete, not merely an open WebSocket, gates microphone transmission.
      let setupResolve:()=>void=()=>{}
      const setup=new Promise<void>((resolve,reject)=>{setupResolve=resolve;r.rejectSetup=reject})
      void setup.catch(()=>{})
      clearTimeout(r.wait);r.wait=setTimeout(()=>{if(owns())this.stop('O Gemini não confirmou a sessão. Tente novamente.',true)},20000)
      const live=await client.live.connect({
        model:MODEL,
        config:{responseModalities:[Modality.AUDIO],inputAudioTranscription:{},outputAudioTranscription:{},
          speechConfig:{languageCode:'pt-BR',voiceConfig:{prebuiltVoiceConfig:{voiceName:'Charon'}}},
          realtimeInputConfig:{automaticActivityDetection:{silenceDurationMs:650}},
          systemInstruction:'Você é Jarvis, assistente de voz pessoal de Douglas. Fale em português brasileiro, de forma breve, educada, direta e com humor seco. Nesta primeira versão você conversa por voz; não afirme ter acesso à tela, arquivos ou aplicativos.'},
        callbacks:{
          onopen:()=>{},
          onmessage:(message:LiveServerMessage)=>{if(!owns())return;if(message.setupComplete){r.configured=true;setupResolve()}this.handle(r,message)},
          onerror:(e)=>{if(owns())this.stop(explainError(undefined,e.message),true)},
          onclose:(e)=>{if(owns())this.stop(explainError(e.code,e.reason),true)}
        }
      })
      if(!owns()){live.close();return}
      r.session=live;await setup;if(!owns())return;clearTimeout(r.wait);r.rejectSetup=undefined
      r.source=capture.createMediaStreamSource(media);r.node=new AudioWorkletNode(capture,'jarvis-capture')
      r.silent=capture.createGain();r.silent.gain.value=0
      r.node.port.onmessage=(e:MessageEvent<{pcm:ArrayBuffer;level:number}>)=>{
        if(!owns()||!r.configured||!r.session)return
        try{r.session.sendRealtimeInput({audio:{data:pcmToBase64(e.data.pcm),mimeType:'audio/pcm;rate=16000'}})
          if(!r.playback.playing)this.update({level:e.data.level})
        }catch{this.stop('A conexão de áudio foi interrompida. Clique para reconectar.',true)}
      }
      r.source.connect(r.node);r.node.connect(r.silent);r.silent.connect(capture.destination)
      this.update({status:'listening',message:''})
    }catch(e){if(owns())this.stop(explainError(undefined,e instanceof Error?e.name+' '+e.message:''),true)}
  }
  private handle(r:Run,message:LiveServerMessage){
    if(message.goAway){this.update({message:'A conexão do Gemini está terminando. Reinicie a conversa quando ela encerrar.'})}
    const c=message.serverContent;if(!c)return
    try{
      if(c.interrupted){r.playback.clear();r.turnDone=true;this.update({status:'listening',level:0})}
      if(c.inputTranscription?.text){
        if(r.turnDone){r.user='';r.assistant='';r.turnDone=false}
        r.user=appendCaption(r.user,c.inputTranscription.text);this.update({user:r.user,assistant:r.assistant})
      }
      if(c.outputTranscription?.text&&!c.interrupted){r.assistant=appendCaption(r.assistant,c.outputTranscription.text);this.update({assistant:r.assistant})}
      if(!c.interrupted)for(const part of c.modelTurn?.parts??[]){
        if(part.inlineData?.data&&part.inlineData.mimeType?.startsWith('audio/pcm')){this.update({status:'speaking'});r.playback.play(part.inlineData.data)}
      }
      if(c.turnComplete){r.turnDone=true;if(!r.playback.playing)this.update({status:'listening',level:0})}
    }catch{this.stop('O áudio recebido não pôde ser reproduzido. Tente novamente.',true)}
  }
}
