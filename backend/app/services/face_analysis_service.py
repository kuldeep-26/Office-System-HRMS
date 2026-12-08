from io import BytesIO

import cv2
import numpy as np
from fastapi import HTTPException
from PIL import Image, ImageOps, UnidentifiedImageError


class FaceAnalysisService:
    """
    Detects faces in an image using OpenCV's Haar cascade.

    This detects face-like regions only. It does not identify a person
    or establish identity, consent, or liveness.
    """

    def __init__(self):
        cascade_path = (
            cv2.data.haarcascades
            + "haarcascade_frontalface_default.xml"
        )
        self.face_detector = cv2.CascadeClassifier(cascade_path)

        if self.face_detector.empty():
            raise RuntimeError("Unable to load OpenCV face detector")

    def analyze_image(self, image_bytes: bytes) -> dict:
        if not image_bytes:
            raise HTTPException(
                status_code=400,
                detail="Image data is empty",
            )

        try:
            with Image.open(BytesIO(image_bytes)) as image:
                image = ImageOps.exif_transpose(image).convert("RGB")
                image_array = np.array(image)

        except (UnidentifiedImageError, OSError, ValueError):
            raise HTTPException(
                status_code=400,
                detail="Invalid image data",
            )

        # OpenCV expects BGR; convert RGB image to grayscale.
        bgr_image = cv2.cvtColor(image_array, cv2.COLOR_RGB2BGR)
        gray_image = cv2.cvtColor(bgr_image, cv2.COLOR_BGR2GRAY)

        faces = self.face_detector.detectMultiScale(
            gray_image,
            scaleFactor=1.1,
            minNeighbors=5,
            minSize=(60, 60),
        )

        face_count = len(faces)

        return {
            "face_detected": face_count > 0,
            "face_count": face_count,
            "analysis_method": "opencv_haar_cascade",
        }


