// Installateur Windows (.exe) de l'agent de numérisation ARMP.
// Contient les fichiers de l'agent (payload.zip), les décompresse dans un dossier temporaire
// et lance install-agent-windows.ps1, qui installe l'agent pour l'utilisateur connecté.
package main

import (
	"archive/zip"
	"bufio"
	"bytes"
	_ "embed"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

//go:embed payload.zip
var payload []byte

// extract décompresse l'archive dans dest, en refusant tout chemin qui en sortirait.
func extract(data []byte, dest string) error {
	reader, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return err
	}
	root, err := filepath.Abs(dest)
	if err != nil {
		return err
	}
	for _, file := range reader.File {
		target := filepath.Join(root, filepath.FromSlash(file.Name))
		if target != root && !strings.HasPrefix(target, root+string(os.PathSeparator)) {
			return fmt.Errorf("chemin refusé dans l'archive : %s", file.Name)
		}
		if file.FileInfo().IsDir() {
			if err := os.MkdirAll(target, 0o755); err != nil {
				return err
			}
			continue
		}
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return err
		}
		in, err := file.Open()
		if err != nil {
			return err
		}
		out, err := os.OpenFile(target, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o644)
		if err != nil {
			in.Close()
			return err
		}
		_, copyErr := io.Copy(out, in)
		in.Close()
		if closeErr := out.Close(); copyErr == nil {
			copyErr = closeErr
		}
		if copyErr != nil {
			return copyErr
		}
	}
	return nil
}

func waitForEnter() {
	fmt.Print("\nAppuyez sur Entrée pour fermer cette fenêtre…")
	bufio.NewReader(os.Stdin).ReadString('\n')
}

func run() int {
	fmt.Println("Agent de numérisation ARMP — installation")
	fmt.Println()
	work, err := os.MkdirTemp("", "armp-agent-")
	if err != nil {
		fmt.Println("Impossible de créer un dossier temporaire :", err)
		return 1
	}
	defer os.RemoveAll(work)
	if err := extract(payload, work); err != nil {
		fmt.Println("Fichiers de l'agent illisibles :", err)
		return 1
	}
	script := filepath.Join(work, "agent-numerisation-armp", "install-agent-windows.ps1")
	cmd := exec.Command("powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script)
	cmd.Dir = filepath.Dir(script)
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	if err := cmd.Run(); err != nil {
		if exit, ok := err.(*exec.ExitError); ok {
			return exit.ExitCode()
		}
		fmt.Println("Lancement de PowerShell impossible :", err)
		return 1
	}
	return 0
}

func main() {
	code := run()
	waitForEnter()
	os.Exit(code)
}
