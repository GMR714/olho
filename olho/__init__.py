"""olho: let an AI agent watch a whole video.

The video is indexed without AI (only the frames that bring something new are kept), laid out as contact sheets with
the timestamp on each frame, and shown to Claude in rounds: the whole map first, then the windows it asks to see up
close. See ``docs/DESIGN.md``.
"""
from olho.index import open_index
from olho.watch import OPUS, SONNET, ask, check, diary, find

__version__ = "0.1.0"
__all__ = ["OPUS", "SONNET", "ask", "check", "diary", "find", "open_index", "__version__"]
