# Speaker labels

This works out who speaks when and adds it to the transcript. It runs on this machine and needs no account.

1. Ask how many people speak, unless the user said so. A wrong number is the most common cause of wrong labels.

2. Transcribe with the command in the skill. The labels need the word times that `--word_timestamps True` writes.

3. Download the two models, about 35 MB:

   ```bash
   mkdir -p speaker-models && cd speaker-models
   curl -LO https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-segmentation-models/sherpa-onnx-pyannote-segmentation-3-0.tar.bz2
   curl -LO https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/wespeaker_en_voxceleb_resnet34_LM.onnx
   tar xf sherpa-onnx-pyannote-segmentation-3-0.tar.bz2 && cd ..
   ```

   The second address spells "recongition" that way.

4. Save this as `label_speakers.py`:

   ```python
   """Usage: label_speakers.py <recording> <transcript.json> <number of speakers>"""
   import json
   import sys

   import av
   import numpy as np
   import sherpa_onnx

   recording, transcript, speakers = sys.argv[1], sys.argv[2], int(sys.argv[3])

   resampler = av.AudioResampler(format="flt", layout="mono", rate=16000)
   with av.open(recording) as file:
       parts = [
           part.to_ndarray().reshape(-1)
           for frame in file.decode(audio=0)
           for part in resampler.resample(frame)
       ]
   samples = np.concatenate(parts)

   models = "speaker-models"
   config = sherpa_onnx.OfflineSpeakerDiarizationConfig(
       segmentation=sherpa_onnx.OfflineSpeakerSegmentationModelConfig(
           pyannote=sherpa_onnx.OfflineSpeakerSegmentationPyannoteModelConfig(
               model=f"{models}/sherpa-onnx-pyannote-segmentation-3-0/model.onnx"
           )
       ),
       embedding=sherpa_onnx.SpeakerEmbeddingExtractorConfig(
           model=f"{models}/wespeaker_en_voxceleb_resnet34_LM.onnx"
       ),
       clustering=sherpa_onnx.FastClusteringConfig(num_clusters=speakers),
       min_duration_on=0.3,
       min_duration_off=0.5,
   )
   turns = sherpa_onnx.OfflineSpeakerDiarization(config).process(samples).sort_by_start_time()


   def speaker_at(moment):
       """The speaker of the turn that covers this moment, or of the nearest one."""
       return min(turns, key=lambda t: max(t.start - moment, moment - t.end, 0)).speaker


   lines = []
   with open(transcript, encoding="utf-8") as file:
       for segment in json.load(file)["segments"]:
           for word in segment["words"]:
               who = speaker_at((word["start"] + word["end"]) / 2)
               if not lines or lines[-1][1] != who:
                   lines.append([word["start"], who, ""])
               lines[-1][2] += word["word"]

   with open(transcript.replace(".json", "-speakers.txt"), "w", encoding="utf-8") as file:
       for start, who, text in lines:
           s = int(start)
           print(f"[{s // 3600}:{s // 60 % 60:02}:{s % 60:02}] Speaker {who + 1}: {text.strip()}", file=file)
   ```

5. Run it with the number of speakers. It writes `transcript/meeting-speakers.txt`:

   ```bash
   uv run --no-project --python 3.12 --with sherpa-onnx --with av --with numpy python label_speakers.py "meeting.m4a" transcript/meeting.json 3
   ```

Read the result against the conversation: a question and its answer should not carry the same label. Labels are least reliable where people talk over each other and for very short replies. Say so when you hand it over.

Replace "Speaker 1" with a name only when the recording says who it is, such as an introduction, or the user tells you. Never guess a name from a voice.
