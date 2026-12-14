import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from '@/hooks/use-toast';
import { Phone, PhoneOff, Mic, MicOff, Video, VideoOff, MonitorUp, X } from 'lucide-react';

const db = supabase as any;

type CallType = 'audio' | 'video';
type CallSignal = {
  id: string;
  call_id: string;
  conversation_id: string;
  sender_id: string;
  recipient_id: string;
  signal_type: 'offer' | 'answer' | 'ice-candidate' | 'accept' | 'decline' | 'end';
  payload: Record<string, any>;
};
type CallState = { id: string; conversationId: string; type: CallType; initiatorId: string };
type IncomingCall = { callId: string; conversationId: string; from: string; type: CallType; description: RTCSessionDescriptionInit };

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
];

const MAX_CALL_PARTICIPANTS = 4;

const MediaTile: React.FC<{ stream: MediaStream; label: string; muted?: boolean; video?: boolean }> = ({ stream, label, muted = false, video = true }) => {
  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement>(null);
  useEffect(() => {
    if (mediaRef.current) {
      mediaRef.current.srcObject = stream;
      void mediaRef.current.play().catch(() => undefined);
    }
  }, [stream]);
  return (
    <div className="relative min-h-28 overflow-hidden rounded-xl border border-slate-700 bg-slate-900">
      {video ? (
        <video ref={mediaRef as React.RefObject<HTMLVideoElement>} autoPlay playsInline muted={muted} className="h-full min-h-28 w-full object-cover" />
      ) : (
        <audio ref={mediaRef as React.RefObject<HTMLAudioElement>} autoPlay muted={muted} />
      )}
      <span className="absolute bottom-2 left-2 rounded-md bg-black/60 px-2 py-1 text-[10px] text-white">{label}</span>
    </div>
  );
};

interface Props {
  conversationId: string;
  userId: string;
  participantIds: string[];
  participantNames: Record<string, string>;
  showControls?: boolean;
}

const StaffChatCallControls: React.FC<Props> = ({ conversationId, userId, participantIds, participantNames, showControls = true }) => {
  const [activeCall, setActiveCall] = useState<CallState | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [micEnabled, setMicEnabled] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [sharingScreen, setSharingScreen] = useState(false);
  const [callBusy, setCallBusy] = useState(false);
  const [controlsTarget, setControlsTarget] = useState<HTMLElement | null>(null);
  const iceServersRef = useRef<RTCIceServer[]>(DEFAULT_ICE_SERVERS);
  const peerConnections = useRef<Map<string, RTCPeerConnection>>(new Map());
  const pendingCandidates = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const activeCallRef = useRef<CallState | null>(null);
  const incomingRef = useRef<IncomingCall | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const finishCallRef = useRef<(notifyPeers?: boolean) => Promise<void>>(async () => undefined);

  useEffect(() => { activeCallRef.current = activeCall; }, [activeCall]);
  useEffect(() => { incomingRef.current = incomingCall; }, [incomingCall]);
  useEffect(() => {
    setControlsTarget(showControls ? document.getElementById('staff-chat-call-controls') : null);
  }, [showControls, conversationId]);

  const sendSignal = useCallback(async (
    call: CallState,
    recipientId: string,
    signalType: CallSignal['signal_type'],
    payload: Record<string, any> = {}
  ) => {
    if (recipientId === userId) return;
    const { error } = await db.from('staff_chat_call_signals').insert({
      call_id: call.id,
      conversation_id: call.conversationId,
      sender_id: userId,
      recipient_id: recipientId,
      signal_type: signalType,
      payload,
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    });
    if (error) throw error;
  }, [userId]);

  const loadIceServers = useCallback(async () => {
    iceServersRef.current = DEFAULT_ICE_SERVERS;
    const { data, error } = await supabase.functions.invoke('staff-chat-ice-config');
    if (error) {
      console.warn('Temporary TURN credentials are unavailable; using STUN fallback:', error.message);
      return;
    }
    const turnServers = Array.isArray(data?.iceServers) ? data.iceServers as RTCIceServer[] : [];
    iceServersRef.current = [...DEFAULT_ICE_SERVERS, ...turnServers];
  }, []);

  const closePeer = useCallback((remoteId: string) => {
    const pc = peerConnections.current.get(remoteId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.close();
      peerConnections.current.delete(remoteId);
    }
    pendingCandidates.current.delete(remoteId);
    setRemoteStreams(current => {
      const next = { ...current };
      delete next[remoteId];
      return next;
    });
  }, []);

  const makePeer = useCallback((remoteId: string, call: CallState) => {
    const existing = peerConnections.current.get(remoteId);
    if (existing && existing.connectionState !== 'closed') return existing;
    const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
    const stream = localStreamRef.current;
    const screenStream = screenStreamRef.current;
    stream?.getTracks().filter(track => !screenStream || track.kind !== 'video')
      .forEach(track => pc.addTrack(track, stream));
    screenStream?.getVideoTracks().forEach(track => pc.addTrack(track, screenStream));
    pc.onicecandidate = event => {
      if (event.candidate) void sendSignal(call, remoteId, 'ice-candidate', { candidate: event.candidate.toJSON() }).catch(error => {
        console.error('Staff call ICE signal failed:', error);
      });
    };
    pc.ontrack = event => {
      const incomingStream = event.streams[0] || new MediaStream([event.track]);
      setRemoteStreams(current => {
        const existingStream = current[remoteId];
        if (existingStream) {
          if (!existingStream.getTracks().some(track => track.id === event.track.id)) {
            existingStream.addTrack(event.track);
          }
          return { ...current, [remoteId]: existingStream };
        }
        return { ...current, [remoteId]: incomingStream };
      });
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        toast({ title: 'Call connection interrupted', description: `Connection to ${participantNames[remoteId] || 'a participant'} is unstable. Check the network or TURN configuration.` });
      }
    };
    peerConnections.current.set(remoteId, pc);
    return pc;
  }, [participantNames, sendSignal]);

  const flushCandidates = useCallback(async (remoteId: string, pc: RTCPeerConnection) => {
    const pending = pendingCandidates.current.get(remoteId) || [];
    pendingCandidates.current.delete(remoteId);
    for (const candidate of pending) {
      try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch (error) { console.warn('Could not add queued ICE candidate', error); }
    }
  }, []);

  const createOfferTo = useCallback(async (remoteId: string, call: CallState) => {
    if (userId >= remoteId || peerConnections.current.has(remoteId)) return;
    const pc = makePeer(remoteId, call);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await sendSignal(call, remoteId, 'offer', { description: pc.localDescription, call_type: call.type });
  }, [userId, makePeer, sendSignal]);

  const answerOffer = useCallback(async (signal: CallSignal, call: CallState) => {
    let pc = peerConnections.current.get(signal.sender_id);
    if (!pc) pc = makePeer(signal.sender_id, call);
    if (!pc.remoteDescription) {
      await pc.setRemoteDescription(new RTCSessionDescription(signal.payload.description as RTCSessionDescriptionInit));
      await flushCandidates(signal.sender_id, pc);
    }
    if (pc.signalingState === 'have-remote-offer') {
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await sendSignal(call, signal.sender_id, 'answer', { description: pc.localDescription });
    }
  }, [makePeer, flushCandidates, sendSignal]);

  const handleSignal = useCallback(async (signal: CallSignal) => {
    const currentCall = activeCallRef.current;
    if (signal.signal_type === 'offer') {
      const type = (signal.payload.call_type === 'video' ? 'video' : 'audio') as CallType;
      if (currentCall?.id === signal.call_id) {
        await answerOffer(signal, currentCall);
      } else if (!currentCall) {
        setIncomingCall({
          callId: signal.call_id,
          conversationId: signal.conversation_id,
          from: signal.sender_id,
          type,
          description: signal.payload.description as RTCSessionDescriptionInit,
        });
      } else if (currentCall.id !== signal.call_id) {
        const busyCall: CallState = { id: signal.call_id, conversationId: signal.conversation_id, type, initiatorId: signal.sender_id };
        await sendSignal(busyCall, signal.sender_id, 'decline');
      }
      await db.from('staff_chat_call_signals').delete().eq('id', signal.id);
      return;
    }
    if (signal.signal_type === 'answer') {
      const pc = peerConnections.current.get(signal.sender_id);
      if (pc && !pc.remoteDescription) {
        await pc.setRemoteDescription(new RTCSessionDescription(signal.payload.description as RTCSessionDescriptionInit));
        await flushCandidates(signal.sender_id, pc);
      }
      await db.from('staff_chat_call_signals').delete().eq('id', signal.id);
      return;
    }
    if (signal.signal_type === 'ice-candidate') {
      const candidate = signal.payload.candidate as RTCIceCandidateInit;
      const pc = peerConnections.current.get(signal.sender_id);
      if (pc?.remoteDescription) {
        try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch (error) { console.warn('Could not add ICE candidate', error); }
      } else {
        pendingCandidates.current.set(signal.sender_id, [...(pendingCandidates.current.get(signal.sender_id) || []), candidate]);
      }
      await db.from('staff_chat_call_signals').delete().eq('id', signal.id);
      return;
    }
    if (signal.signal_type === 'accept' && currentCall?.id === signal.call_id) {
      if (userId < signal.sender_id) await createOfferTo(signal.sender_id, currentCall);
      await db.from('staff_chat_call_signals').delete().eq('id', signal.id);
      return;
    }
    if (signal.signal_type === 'decline' || signal.signal_type === 'end') {
      closePeer(signal.sender_id);
      if (incomingRef.current?.callId === signal.call_id) {
        setIncomingCall(null);
        incomingRef.current = null;
      }
      if (activeCallRef.current?.id === signal.call_id && peerConnections.current.size === 0) {
        await finishCallRef.current(false);
      }
      await db.from('staff_chat_call_signals').delete().eq('id', signal.id);
      return;
    }
  }, [answerOffer, flushCandidates, userId, createOfferTo, closePeer, sendSignal]);

  useEffect(() => {
    const channel = supabase.channel(`staff-call-signals-${userId}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'staff_chat_call_signals',
        filter: `recipient_id=eq.${userId}`,
      }, payload => { void handleSignal(payload.new as CallSignal).catch(error => console.error('Call signal handling failed:', error)); })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [userId, handleSignal]);

  const getLocalMedia = async (type: CallType) => {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser does not support microphone or camera access.');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: type === 'video' });
    localStreamRef.current = stream;
    setLocalStream(stream);
    setMicEnabled(true);
    setCameraEnabled(type === 'video');
    return stream;
  };

  const initiateCall = async (type: CallType) => {
    if (!conversationId || callBusy || activeCall) return;
    const targets = [...new Set(participantIds.filter(id => id !== userId))];
    if (!targets.length) {
      toast({ title: 'No other participants', description: 'Invite another staff member before starting a call.', variant: 'destructive' });
      return;
    }
    if (targets.length + 1 > MAX_CALL_PARTICIPANTS) {
      toast({ title: 'Call size limit', description: `Peer-to-peer group calls currently support up to ${MAX_CALL_PARTICIPANTS} participants.`, variant: 'destructive' });
      return;
    }
    setCallBusy(true);
    try {
      const { data: callRow, error } = await db.from('staff_chat_calls').insert({
        conversation_id: conversationId, initiated_by: userId, call_type: type, status: 'ringing',
      }).select('*').single();
      if (error) throw error;
      const call: CallState = { id: callRow.id, conversationId, type, initiatorId: userId };
      setActiveCall(call);
      activeCallRef.current = call;
      await db.from('staff_chat_call_participants').insert({ call_id: call.id, conversation_id: conversationId, user_id: userId });
      await loadIceServers();
      await getLocalMedia(type);
      for (const targetId of targets) {
        const pc = makePeer(targetId, call);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await sendSignal(call, targetId, 'offer', { description: pc.localDescription, call_type: type });
      }
    } catch (error: any) {
      toast({ title: 'Could not start call', description: error?.message || 'Check camera and microphone permissions.', variant: 'destructive' });
      await finishCallRef.current(false);
    } finally {
      setCallBusy(false);
    }
  };

  const acceptCall = async () => {
    const incoming = incomingRef.current;
    if (!incoming || callBusy) return;
    setCallBusy(true);
    try {
      const call: CallState = {
        id: incoming.callId, conversationId: incoming.conversationId, type: incoming.type, initiatorId: incoming.from,
      };
      setActiveCall(call);
      activeCallRef.current = call;
      await loadIceServers();
      await getLocalMedia(incoming.type);
      await db.from('staff_chat_call_participants').upsert({
        call_id: call.id, conversation_id: call.conversationId, user_id: userId,
      }, { onConflict: 'call_id,user_id' });
      const offerSignal: CallSignal = {
        id: crypto.randomUUID(), call_id: call.id, conversation_id: call.conversationId,
        sender_id: incoming.from, recipient_id: userId, signal_type: 'offer',
        payload: { description: incoming.description, call_type: incoming.type },
      };
      await answerOffer(offerSignal, call);
      const { data: existingParticipants } = await db.from('staff_chat_call_participants')
        .select('user_id').eq('call_id', call.id).is('left_at', null);
      for (const participant of existingParticipants || []) {
        if (participant.user_id === userId) continue;
        if (participant.user_id !== incoming.from) {
          await sendSignal(call, participant.user_id, 'accept');
          if (userId < participant.user_id) await createOfferTo(participant.user_id, call);
        }
      }
      await db.from('staff_chat_calls').update({ status: 'active' }).eq('id', call.id);
      setIncomingCall(null);
      incomingRef.current = null;
    } catch (error: any) {
      toast({ title: 'Could not join call', description: error?.message || 'Check microphone and camera permissions.', variant: 'destructive' });
      await finishCallRef.current(false);
    } finally {
      setCallBusy(false);
    }
  };

  const declineCall = async () => {
    const incoming = incomingRef.current;
    if (incoming) {
      const call: CallState = { id: incoming.callId, conversationId: incoming.conversationId, type: incoming.type, initiatorId: incoming.from };
      try { await sendSignal(call, incoming.from, 'decline'); } catch (error) { console.warn(error); }
    }
    setIncomingCall(null);
    incomingRef.current = null;
  };

  const finishCall = useCallback(async (notifyPeers = true) => {
    const call = activeCallRef.current;
    if (call && notifyPeers) {
      const peers = [...peerConnections.current.keys()];
      await Promise.all(peers.map(id => sendSignal(call, id, 'end').catch(() => undefined)));
    }
    if (call) {
      await db.from('staff_chat_call_participants').update({ left_at: new Date().toISOString() })
        .eq('call_id', call.id).eq('user_id', userId);
      const { data: remaining } = await db.from('staff_chat_call_participants')
        .select('user_id').eq('call_id', call.id).is('left_at', null);
      if (!remaining?.length) {
        await db.from('staff_chat_calls').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('id', call.id);
      }
    }
    peerConnections.current.forEach(pc => pc.close());
    peerConnections.current.clear();
    pendingCandidates.current.clear();
    localStreamRef.current?.getTracks().forEach(track => track.stop());
    screenStreamRef.current?.getTracks().forEach(track => { track.onended = null; track.stop(); });
    localStreamRef.current = null;
    screenStreamRef.current = null;
    setLocalStream(null);
    setRemoteStreams({});
    setSharingScreen(false);
    setActiveCall(null);
    activeCallRef.current = null;
  }, [sendSignal, userId]);
  finishCallRef.current = finishCall;

  const toggleMicrophone = () => {
    const next = !micEnabled;
    localStreamRef.current?.getAudioTracks().forEach(track => { track.enabled = next; });
    setMicEnabled(next);
  };

  const toggleCamera = () => {
    const next = !cameraEnabled;
    localStreamRef.current?.getVideoTracks().forEach(track => { track.enabled = next; });
    setCameraEnabled(next);
  };

  const toggleScreenShare = async () => {
    if (!activeCall) return;
    if (sharingScreen) {
      screenStreamRef.current?.getTracks().forEach(track => { track.onended = null; track.stop(); });
      screenStreamRef.current = null;
      const cameraTrack = localStreamRef.current?.getVideoTracks()[0] || null;
      for (const pc of peerConnections.current.values()) {
        const sender = pc.getSenders().find(item => item.track?.kind === 'video');
        if (sender) await sender.replaceTrack(cameraTrack);
      }
      setSharingScreen(false);
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      toast({ title: 'Screen sharing unavailable', description: 'This browser or device does not support screen capture. Try a supported desktop browser.' });
      return;
    }
    try {
      const screen = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      screenStreamRef.current = screen;
      const track = screen.getVideoTracks()[0];
      for (const pc of peerConnections.current.values()) {
        const sender = pc.getSenders().find(item => item.track?.kind === 'video');
        if (sender) await sender.replaceTrack(track);
        else pc.addTrack(track, screen);
      }
      track.onended = () => {
        const cameraTrack = localStreamRef.current?.getVideoTracks()[0] || null;
        for (const pc of peerConnections.current.values()) {
          const sender = pc.getSenders().find(item => item.track?.kind === 'video');
          if (sender) void sender.replaceTrack(cameraTrack);
        }
        screenStreamRef.current = null;
        setSharingScreen(false);
      };
      setSharingScreen(true);
    } catch (error: any) {
      toast({ title: 'Screen share cancelled', description: error?.message || 'Screen sharing permission was not granted.' });
    }
  };

  useEffect(() => {
    return () => {
      const call = activeCallRef.current;
      if (call) {
        const now = new Date().toISOString();
        for (const recipientId of peerConnections.current.keys()) {
          void db.from('staff_chat_call_signals').insert({
            call_id: call.id, conversation_id: call.conversationId,
            sender_id: userId, recipient_id: recipientId, signal_type: 'end',
            payload: {}, expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
          });
        }
        void db.from('staff_chat_call_participants').update({ left_at: now })
          .eq('call_id', call.id).eq('user_id', userId)
          .then(async () => {
            const { data: remaining } = await db.from('staff_chat_call_participants')
              .select('user_id').eq('call_id', call.id).is('left_at', null);
            if (!remaining?.length) {
              await db.from('staff_chat_calls').update({ status: 'ended', ended_at: now }).eq('id', call.id);
            }
          });
      }
      peerConnections.current.forEach(pc => pc.close());
      localStreamRef.current?.getTracks().forEach(track => track.stop());
      screenStreamRef.current?.getTracks().forEach(track => { track.onended = null; track.stop(); });
    };
  }, [userId]);

  return (
    <>
      {showControls && controlsTarget && createPortal(
        <div className="flex flex-wrap items-center gap-1">
          <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5 border-emerald-500/30 bg-emerald-500/10 px-2 text-xs text-emerald-100 hover:bg-emerald-500/20 hover:text-white" aria-label="Start voice call" title="Start voice call" disabled={callBusy || !conversationId || !!activeCall} onClick={() => void initiateCall('audio')}><Phone className="h-4 w-4 shrink-0" /><span>Voice call</span></Button>
          <Button type="button" variant="outline" size="sm" className="h-9 gap-1.5 border-sky-500/30 bg-sky-500/10 px-2 text-xs text-sky-100 hover:bg-sky-500/20 hover:text-white" aria-label="Start video call" title="Start video call" disabled={callBusy || !conversationId || !!activeCall} onClick={() => void initiateCall('video')}><Video className="h-4 w-4 shrink-0" /><span>Video call</span></Button>
          {activeCall && <Badge className="bg-emerald-500/15 text-emerald-300">Call active</Badge>}
        </div>,
        controlsTarget
      )}

      {incomingCall && (
        <div className="staff-call-surface fixed inset-x-3 top-20 z-[150] mx-auto max-w-md rounded-2xl border border-emerald-500/30 bg-slate-900 p-4 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/15"><Phone className="h-5 w-5 text-emerald-300" /></div>
            <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-white">Incoming {incomingCall.type} call</p><p className="text-xs text-slate-400">{participantNames[incomingCall.from] || 'Staff member'} is calling</p></div>
          </div>
          <div className="mt-4 flex gap-2"><Button className="flex-1 bg-emerald-600 hover:bg-emerald-700" onClick={() => void acceptCall()} disabled={callBusy}>Accept</Button><Button variant="destructive" className="flex-1" onClick={() => void declineCall()}>Decline</Button></div>
        </div>
      )}

      {activeCall && (
        <div className="staff-call-surface fixed inset-0 z-[160] flex flex-col bg-slate-950/95 p-3 backdrop-blur-sm sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div><p className="text-sm font-semibold text-white">Bridgefort staff call</p><p className="text-xs text-slate-400">{Object.keys(remoteStreams).length + 1} participant(s) · Peer-to-peer encrypted media</p></div>
            <Button variant="ghost" size="icon" onClick={() => void finishCall()} className="text-slate-400"><X className="h-5 w-5" /></Button>
          </div>
          <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-auto py-4 sm:grid-cols-2">
            {localStream && <MediaTile stream={localStream} label="You" muted video={activeCall.type === 'video' || sharingScreen} />}
            {Object.entries(remoteStreams).map(([remoteId, stream]) => (
              <MediaTile key={remoteId} stream={stream} label={participantNames[remoteId] || 'Staff member'} video={activeCall.type === 'video' || sharingScreen} />
            ))}
            {!Object.keys(remoteStreams).length && <div className="flex min-h-32 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-xs text-slate-500">Waiting for other participants to connect…</div>}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 border-t border-slate-800 pt-4">
            <Button variant={micEnabled ? 'secondary' : 'destructive'} size="icon" onClick={toggleMicrophone} title={micEnabled ? 'Mute microphone' : 'Unmute microphone'}>{micEnabled ? <Mic className="h-4 w-4" /> : <MicOff className="h-4 w-4" />}</Button>
            {activeCall.type === 'video' && <Button variant={cameraEnabled ? 'secondary' : 'destructive'} size="icon" onClick={toggleCamera} title={cameraEnabled ? 'Turn camera off' : 'Turn camera on'}>{cameraEnabled ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}</Button>}
            <Button variant={sharingScreen ? 'default' : 'secondary'} className="h-11 min-w-[136px] gap-2 border border-sky-400/40 px-4 text-sm font-semibold" onClick={() => void toggleScreenShare()} title={sharingScreen ? 'Stop sharing screen' : 'Share your screen during this call'} aria-label={sharingScreen ? 'Stop sharing screen' : 'Share screen'}><MonitorUp className="h-4 w-4 shrink-0" /><span>{sharingScreen ? 'Stop sharing' : 'Share screen'}</span></Button>
            <Button variant="destructive" className="rounded-full px-5" onClick={() => void finishCall()}><PhoneOff className="mr-2 h-4 w-4" /> End call</Button>
          </div>
          {iceServersRef.current.length === DEFAULT_ICE_SERVERS.length && <p className="mt-3 text-center text-[10px] text-amber-300">STUN-only connectivity is active. For reliable calls on restrictive mobile or office networks, configure the server-side TURN secrets.</p>}
        </div>
      )}
    </>
  );
};

export default StaffChatCallControls;
