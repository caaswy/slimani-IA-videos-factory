import os
import tempfile

import gradio as gr
import numpy as np
import soundfile as sf
import spaces
from voxcpm import VoxCPM

MODEL_ID = "openbmb/VoxCPM2"
DEFAULT_CONTROL = (
    "A real young boy's natural speaking voice, around 6 years old. "
    "Small child's vocal tract, innocent childish tone, light and youthful "
    "resonance, natural child speech. Definitely not an adult male voice."
)

_model = None


def get_model():
    global _model
    if _model is None:
        # Load only when a GPU-backed request is running.
        _model = VoxCPM.from_pretrained(MODEL_ID, load_denoiser=False)
    return _model


@spaces.GPU(duration=120)
def generate(control_instruction, target_text, steps):
    control_instruction = (control_instruction or "").strip()
    target_text = (target_text or "").strip()
    if not control_instruction:
        raise gr.Error("Enter a voice description.")
    if not target_text:
        raise gr.Error("Enter the text to speak.")
    if len(control_instruction) > 500 or len(target_text) > 500:
        raise gr.Error("Keep each field under 500 characters for this test.")

    model = get_model()
    audio = model.generate(
        text=f"({control_instruction}){target_text}",
        cfg_value=2.0,
        inference_timesteps=int(steps),
        normalize=True,
        denoise=False,
    )
    audio = np.asarray(audio, dtype=np.float32).squeeze()
    if audio.size == 0:
        raise gr.Error("The model returned empty audio.")

    handle, output_path = tempfile.mkstemp(suffix=".wav")
    os.close(handle)
    sf.write(output_path, audio, model.tts_model.sample_rate)
    return output_path


with gr.Blocks(title="Slimani VoxCPM2 Voice Test") as demo:
    gr.Markdown(
        "# Slimani — VoxCPM2 voice experiment\n"
        "**Isolated test only.** No production connection. "
        "The first generation may take several minutes while the model loads."
    )
    control = gr.Textbox(
        label="Control Instruction",
        value=DEFAULT_CONTROL,
        lines=4,
        max_lines=6,
    )
    target = gr.Textbox(
        label="Target Text",
        placeholder="Type a short sentence in English, Arabic, Moroccan Darija, or Egyptian Arabic.",
        lines=3,
        max_lines=5,
    )
    steps = gr.Slider(5, 12, value=8, step=1, label="Inference steps (higher may be slower)")
    run = gr.Button("Generate voice sample", variant="primary")
    audio_out = gr.Audio(label="Generated sample", type="filepath")
    run.click(generate, inputs=[control, target, steps], outputs=audio_out)
    gr.Markdown(
        "Do not use this tool to imitate a real person. Generated speech should be "
        "identified as AI-generated. Voice-design results may vary between runs."
    )

if __name__ == "__main__":
    demo.queue().launch()
