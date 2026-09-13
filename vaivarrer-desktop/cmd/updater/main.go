package main

import (
	"flag"
	"fmt"
	"io"
	"os"
	"os/exec"
	"time"
)

func main() {
	var waitPID int
	var source string
	var target string
	var relaunch bool

	flag.IntVar(&waitPID, "wait-pid", 0, "PID of the parent process to wait for")
	flag.StringVar(&source, "source", "", "Path to the new executable")
	flag.StringVar(&target, "target", "", "Path to the original executable to be replaced")
	flag.BoolVar(&relaunch, "relaunch", false, "Whether to launch the target after replacing")
	flag.Parse()

	if source == "" || target == "" {
		fmt.Fprintln(os.Stderr, "Error: --source and --target are required")
		os.Exit(1)
	}

	fmt.Fprintf(os.Stderr, "Starting updater. wait-pid: %d, source: %s, target: %s, relaunch: %v\n", waitPID, source, target, relaunch)

	if waitPID > 0 {
		fmt.Fprintf(os.Stderr, "Waiting for process %d to terminate...\n", waitPID)
		timeout := time.After(30 * time.Second)
		ticker := time.NewTicker(200 * time.Millisecond)
		defer ticker.Stop()

	waitLoop:
		for {
			select {
			case <-timeout:
				fmt.Fprintln(os.Stderr, "Warning: timed out waiting for process to terminate. Proceeding anyway.")
				break waitLoop
			case <-ticker.C:
				p, err := os.FindProcess(waitPID)
				if err == nil {
					// According to the prompt we can use process.Wait(), or just signal 0.
					// On Windows Wait() only works on children, so it will likely fail immediately.
					// Let's just try Wait, but ignore the error and rely on file lock checks.
					go func() {
						_, _ = p.Wait()
					}()
				}
				
				f, err := os.OpenFile(target, os.O_RDWR|os.O_APPEND, 0)
				if err == nil {
					f.Close()
					break waitLoop
				}
			}
		}
	}

	fmt.Fprintln(os.Stderr, "Replacing file...")
	
	err := os.Rename(source, target)
	if err != nil {
		fmt.Fprintf(os.Stderr, "Rename failed: %v. Falling back to copy.\n", err)
		err = copyFile(source, target)
		if err != nil {
			fmt.Fprintf(os.Stderr, "Error copying file: %v\n", err)
			os.Exit(1)
		}
		os.Remove(source)
	} else {
		fmt.Fprintln(os.Stderr, "Rename successful.")
	}

	if relaunch {
		fmt.Fprintf(os.Stderr, "Relaunching %s...\n", target)
		cmd := exec.Command(target)
		err := cmd.Start()
		if err != nil {
			fmt.Fprintf(os.Stderr, "Error relaunching: %v\n", err)
			os.Exit(1)
		}
	}

	fmt.Fprintln(os.Stderr, "Update complete.")
	os.Exit(0)
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()

	out, err := os.OpenFile(dst, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0755)
	if err != nil {
		return err
	}
	defer out.Close()

	_, err = io.Copy(out, in)
	if err != nil {
		return err
	}

	return out.Sync()
}
