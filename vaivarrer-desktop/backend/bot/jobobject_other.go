//go:build !windows

package bot

type JobObject struct{}

func CreateJob() (*JobObject, error) {
	return &JobObject{}, nil
}

func (j *JobObject) AssignPid(pid int) error {
	return nil
}

func (j *JobObject) Close() error {
	return nil
}
