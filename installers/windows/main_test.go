package main

import (
	"archive/zip"
	"bytes"
	"os"
	"path/filepath"
	"testing"
)

func zipOf(t *testing.T, files map[string]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	w := zip.NewWriter(&buf)
	for name, content := range files {
		f, err := w.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		f.Write([]byte(content))
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestExtractWritesFiles(t *testing.T) {
	dest := t.TempDir()
	data := zipOf(t, map[string]string{"agent-numerisation-armp/discovery/index.js": "ok"})
	if err := extract(data, dest); err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(filepath.Join(dest, "agent-numerisation-armp", "discovery", "index.js"))
	if err != nil || string(got) != "ok" {
		t.Fatalf("fichier extrait incorrect : %q, %v", got, err)
	}
}

func TestExtractRejectsEscapingPaths(t *testing.T) {
	data := zipOf(t, map[string]string{"../evil.txt": "x"})
	if err := extract(data, t.TempDir()); err == nil {
		t.Fatal("un chemin qui sort du dossier doit être refusé")
	}
}

func TestPayloadContainsInstaller(t *testing.T) {
	dest := t.TempDir()
	if err := extract(payload, dest); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(dest, "agent-numerisation-armp", "install-agent-windows.ps1")); err != nil {
		t.Fatal("install-agent-windows.ps1 manque dans l'installateur :", err)
	}
}
