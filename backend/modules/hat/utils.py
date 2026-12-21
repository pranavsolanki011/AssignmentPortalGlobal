from abc import ABC, abstractmethod
from typing import Dict, Any

class FaceVerificationStrategy(ABC):
    @abstractmethod
    def verify(self, registered_image_path: str, webcam_image_path: str) -> Dict[str, Any]:
        pass

class DeepFaceStrategy(FaceVerificationStrategy):
    def verify(self, registered_image_path: str, webcam_image_path: str) -> Dict[str, Any]:
        from deepface import DeepFace
        result = DeepFace.verify(
            img1_path=registered_image_path,
            img2_path=webcam_image_path,
            model_name="ArcFace"
        )
        return {
            "verified": result["verified"],
            "distance": result["distance"]
        }

class InsightFaceStrategy(FaceVerificationStrategy):
    def __init__(self):
        import insightface
        from insightface.app import FaceAnalysis
        # Initialize the FaceAnalysis app. 
        # 'buffalo_l' is the default model pack which provides robust face recognition
        self.app = FaceAnalysis(name='buffalo_s')
        # ctx_id=0 means CPU; use -1 for CPU or >0 for GPU depending on the system/version
        self.app.prepare(ctx_id=0, det_size=(640, 640))

    def verify(self, registered_image_path: str, webcam_image_path: str) -> Dict[str, Any]:
        import cv2
        import numpy as np
        
        img1 = cv2.imread(registered_image_path)
        img2 = cv2.imread(webcam_image_path)
        
        if img1 is None or img2 is None:
            raise ValueError("Could not read one or both of the images")

        faces1 = self.app.get(img1)
        faces2 = self.app.get(img2)
        
        if len(faces1) == 0 or len(faces2) == 0:
            return {"verified": False, "distance": float('inf'), "error": "No face detected in one or both images"}
            
        emb1 = faces1[0].embedding
        emb2 = faces2[0].embedding
        
        # Calculate Cosine Similarity
        sim = np.dot(emb1, emb2) / (np.linalg.norm(emb1) * np.linalg.norm(emb2))
        
        # Calculate Euclidean distance for compatibility with the old interface
        distance = np.linalg.norm(emb1 - emb2)
        
        # For buffalo_l (ArcFace), a cosine similarity threshold of 0.4 is a good starting point
        threshold = 0.4
        verified = bool(sim > threshold)
        
        return {
            "verified": verified,
            "distance": float(distance),
            "similarity": float(sim)
        }

class FaceVerifier:
    def __init__(self, strategy: FaceVerificationStrategy):
        self.strategy = strategy

    def verify(self, registered_image_path: str, webcam_image_path: str) -> Dict[str, Any]:
        return self.strategy.verify(registered_image_path, webcam_image_path)

_insight_face_strategy_instance = None
_deepface_strategy_instance = None

def get_insight_face_strategy():
    global _insight_face_strategy_instance
    if _insight_face_strategy_instance is None:
        _insight_face_strategy_instance = InsightFaceStrategy()
    return _insight_face_strategy_instance

def get_deepface_strategy():
    global _deepface_strategy_instance
    if _deepface_strategy_instance is None:
        _deepface_strategy_instance = DeepFaceStrategy()
    return _deepface_strategy_instance

def initialize_insightface():
    """Eagerly initialize InsightFace model and download weights.
    Call this during server startup (lifespan) so the first API request is fast."""
    print("Initializing InsightFace model (downloading weights if needed)...")
    get_insight_face_strategy()
    print("InsightFace model initialized successfully.")

def verify_candidate_face(
    registered_image_path: str,
    webcam_image_path: str,
    strategy_name: str = "insightface"
) -> Dict[str, Any]:
    if strategy_name == "deepface":
        strategy = get_deepface_strategy()
    elif strategy_name == "insightface":
        strategy = get_insight_face_strategy()
    else:
        raise ValueError(f"Unknown face verification strategy: {strategy_name}")
        
    verifier = FaceVerifier(strategy)
    return verifier.verify(registered_image_path, webcam_image_path)