# Titik masuk server FileMate.
# Masuk titik untuk menjalankan server FileMate : python backend/wsgi.py

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from app import create_app  # noqa: E402  (paket backend/app/)

app = create_app()

if __name__ == "__main__":
    print("====================================================")
    print(" Server FileMate aktif di http://127.0.0.1:5000")
    print("====================================================")
    app.run(host="127.0.0.1", port=5000, debug=os.environ.get("FLASK_DEBUG") == "1")
